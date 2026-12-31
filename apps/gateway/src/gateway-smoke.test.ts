import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { type GatewayConfig, serveGateway } from './gateway';

/**
 * Smoke harness gateway end-to-end dengan upstream stub lokal: server
 * gateway nyata (loopback, port efemeral) meneruskan ke stub Meta Model
 * API di loopback juga. Tanpa key asli, tanpa jaringan keluar. Menjalankan:
 * bun run gateway:smoke
 */
const LOCAL_TOKEN = 'token-lokal-smoke';
const SERVER_KEY = 'key-payg-smoke-bukan-asli';

interface SeenUpstream {
	path: string;
	authorization: string | null;
	cookie: string | null;
	apiKey: string | null;
}

let upstream: ReturnType<typeof Bun.serve>;
let gateway: ReturnType<typeof serveGateway>;
let base = '';
const seen: SeenUpstream[] = [];
const logs: string[] = [];

beforeAll(() => {
	upstream = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		async fetch(request) {
			const url = new URL(request.url);
			seen.push({
				path: url.pathname,
				authorization: request.headers.get('authorization'),
				cookie: request.headers.get('cookie'),
				apiKey: request.headers.get('x-api-key')
			});
			if (url.pathname === '/v1/models') {
				return Response.json({ data: [{ id: 'muse-spark-1.3', object: 'model' }] });
			}
			if (url.pathname === '/v1/chat/completions') {
				const body = (await request.json()) as { stream?: boolean };
				if (body.stream) {
					return new Response(
						'data: {"choices":[{"delta":{"content":"ha"}}]}\n\n' +
							'data: {"usage":{"prompt_tokens":5,"completion_tokens":9}}\n\ndata: [DONE]\n\n',
						{ headers: { 'content-type': 'text/event-stream' } }
					);
				}
				return Response.json({
					id: 'chatcmpl-smoke',
					choices: [{ message: { role: 'assistant', content: 'halo dari stub' } }],
					usage: { prompt_tokens: 11, completion_tokens: 7 }
				});
			}
			if (url.pathname === '/v1/messages') {
				return Response.json({
					id: 'msg-smoke',
					content: [{ type: 'text', text: 'halo dari stub' }],
					usage: { input_tokens: 13, output_tokens: 4 }
				});
			}
			return Response.json({ error: 'stub tidak kenal path ini' }, { status: 404 });
		}
	});
	const config: GatewayConfig = {
		host: '127.0.0.1',
		port: 0,
		modelApiKey: SERVER_KEY,
		gatewayToken: LOCAL_TOKEN,
		allowPublic: false,
		maxBodyBytes: 1024 * 1024,
		timeoutMs: 5000
	};
	gateway = serveGateway({
		config,
		upstreamBase: `http://127.0.0.1:${upstream.port}/v1`,
		log: (line) => logs.push(line)
	});
	base = `http://127.0.0.1:${gateway.port}`;
});

afterAll(async () => {
	await gateway.stop(true);
	await upstream.stop(true);
});

const auth = { authorization: `Bearer ${LOCAL_TOKEN}`, 'content-type': 'application/json' };

describe('gateway smoke stub (HTTP nyata loopback)', () => {
	test('healthz + models + chat + messages + streaming + usage', async () => {
		const health = await fetch(`${base}/healthz`);
		expect(health.status).toBe(200);
		expect(await health.text()).not.toContain(SERVER_KEY);

		const models = await fetch(`${base}/v1/models`, { headers: auth });
		expect(models.status).toBe(200);
		expect(await models.text()).toContain('muse-spark-1.3');

		const chat = await fetch(`${base}/v1/chat/completions`, {
			method: 'POST',
			headers: { ...auth, cookie: 'sesi=tidak-boleh-diteruskan' },
			body: JSON.stringify({
				model: 'muse-spark-1.3',
				messages: [{ role: 'user', content: 'prompt-smoke-rahasia' }]
			})
		});
		expect(chat.status).toBe(200);
		expect(await chat.text()).toContain('halo dari stub');

		const messages = await fetch(`${base}/v1/messages`, {
			method: 'POST',
			headers: { 'x-api-key': LOCAL_TOKEN, 'content-type': 'application/json' },
			body: JSON.stringify({
				model: 'muse-spark-1.3',
				max_tokens: 64,
				messages: [{ role: 'user', content: 'halo' }]
			})
		});
		expect(messages.status).toBe(200);
		expect(await messages.text()).toContain('msg-smoke');

		const stream = await fetch(`${base}/v1/chat/completions`, {
			method: 'POST',
			headers: auth,
			body: JSON.stringify({ model: 'muse-spark-1.3', stream: true, messages: [] })
		});
		expect(stream.status).toBe(200);
		expect(await stream.text()).toContain('[DONE]');

		// Upstream hanya melihat key server; cookie/token lokal klien tidak diteruskan.
		expect(seen.map((entry) => entry.path)).toEqual([
			'/v1/models',
			'/v1/chat/completions',
			'/v1/messages',
			'/v1/chat/completions'
		]);
		for (const entry of seen) {
			expect(entry.authorization).toBe(`Bearer ${SERVER_KEY}`);
			expect(entry.cookie).toBeNull();
			expect(entry.apiKey).toBeNull();
		}

		const status = await fetch(`${base}/musang/status`, { headers: auth });
		expect(status.status).toBe(200);
		const body = (await status.json()) as {
			totals: { requests: number; inputTokens: number; outputTokens: number };
		};
		// models (tanpa usage) + chat 11/7 + messages 13/4 + stream 5/9.
		expect(body.totals).toEqual({ requests: 4, inputTokens: 29, outputTokens: 20 });
		expect(logs.join('\n')).not.toContain('prompt-smoke-rahasia');
		expect(logs.join('\n')).not.toContain(SERVER_KEY);
		expect(logs.join('\n')).not.toContain(LOCAL_TOKEN);
	});

	test('token lokal salah ditolak sebelum upstream disentuh', async () => {
		const before = seen.length;
		const refused = await fetch(`${base}/v1/models`, {
			headers: { authorization: 'Bearer salah' }
		});
		expect(refused.status).toBe(401);
		expect(seen.length).toBe(before);
	});
});
