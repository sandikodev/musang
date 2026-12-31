import { describe, expect, test } from 'bun:test';
import { configFromEnv, createGatewayHandler, type GatewayConfig } from './gateway';

const base: GatewayConfig = {
	host: '127.0.0.1',
	port: 8787,
	modelApiKey: 'key-uji-server',
	gatewayToken: 'token-lokal-uji',
	allowPublic: false,
	maxBodyBytes: 1024 * 1024,
	timeoutMs: 5000
};

function handler(fetchFn: typeof fetch, config: GatewayConfig = base, logs: string[] = []) {
	return createGatewayHandler({
		config,
		upstreamBase: 'http://127.0.0.1:9/v1',
		fetchFn,
		log: (line) => logs.push(line)
	});
}

const okFetch = (async () =>
	Response.json({
		id: 'chatcmpl-uji',
		choices: [{ message: { role: 'assistant', content: 'halo' } }],
		usage: { prompt_tokens: 11, completion_tokens: 7 }
	})) as unknown as typeof fetch;

describe('configFromEnv', () => {
	test('default loopback, bind publik ditolak tanpa opt-in', () => {
		expect(configFromEnv({}).host).toBe('127.0.0.1');
		expect(() => configFromEnv({ MUSANG_GATEWAY_HOST: '0.0.0.0' })).toThrow('bukan loopback');
		expect(
			configFromEnv({ MUSANG_GATEWAY_HOST: '0.0.0.0', MUSANG_GATEWAY_ALLOW_PUBLIC: '1' }).host
		).toBe('0.0.0.0');
	});
});

describe('gateway handler', () => {
	test('auth salah 401, tanpa token lokal 503, tanpa key 503', async () => {
		const wrong = await handler(okFetch)(
			new Request('http://x/v1/models', { headers: { authorization: 'Bearer salah' } })
		);
		expect(wrong.status).toBe(401);
		const noToken = await handler(okFetch, { ...base, gatewayToken: '' })(
			new Request('http://x/v1/models')
		);
		expect(noToken.status).toBe(503);
		const noKey = await handler(okFetch, { ...base, modelApiKey: '' })(
			new Request('http://x/v1/models', {
				headers: { authorization: 'Bearer token-lokal-uji' }
			})
		);
		expect(noKey.status).toBe(503);
		expect(await noKey.text()).toContain('PAYG milik sendiri');
	});

	test('forwarding: key server dipakai, cookie/auth klien tidak diteruskan, usage tercatat tanpa prompt', async () => {
		const logs: string[] = [];
		let seen: { url: string; headers: Record<string, string>; body: string } | null = null;
		const fetchFn = (async (url: string, init?: RequestInit) => {
			seen = {
				url: String(url),
				headers: init?.headers as Record<string, string>,
				body: new TextDecoder().decode(init?.body as Uint8Array)
			};
			return Response.json({ usage: { prompt_tokens: 3, completion_tokens: 2 } });
		}) as unknown as typeof fetch;
		const handle = handler(fetchFn, base, logs);
		const response = await handle(
			new Request('http://x/v1/chat/completions', {
				method: 'POST',
				headers: {
					authorization: 'Bearer token-lokal-uji',
					cookie: 'sesi=rahasia-klien',
					'content-type': 'application/json'
				},
				body: JSON.stringify({
					model: 'muse-spark-1.3',
					messages: [{ role: 'user', content: 'prompt-rahasia' }]
				})
			})
		);
		expect(response.status).toBe(200);
		expect(seen?.url).toBe('http://127.0.0.1:9/v1/chat/completions');
		expect(seen?.headers.authorization).toBe('Bearer key-uji-server');
		expect(seen?.headers.cookie).toBeUndefined();
		expect(logs.join('\n')).not.toContain('prompt-rahasia');
		expect(logs.join('\n')).not.toContain('key-uji-server');
		const status = await handle(
			new Request('http://x/musang/status', {
				headers: { authorization: 'Bearer token-lokal-uji' }
			})
		);
		const body = (await status.json()) as { totals: { requests: number; inputTokens: number } };
		expect(body.totals.requests).toBe(1);
		expect(body.totals.inputTokens).toBe(3);
	});

	test('streaming chunk diteruskan dan usage SSE dipungut', async () => {
		const fetchFn = (async () =>
			new Response(
				new ReadableStream({
					start(controller) {
						const encoder = new TextEncoder();
						controller.enqueue(
							encoder.encode('data: {"choices":[{"delta":{"content":"ha"}}]}\n\n')
						);
						controller.enqueue(
							encoder.encode(
								'data: {"usage":{"prompt_tokens":5,"completion_tokens":9}}\n\ndata: [DONE]\n\n'
							)
						);
						controller.close();
					}
				}),
				{ headers: { 'content-type': 'text/event-stream' } }
			)) as unknown as typeof fetch;
		const handle = handler(fetchFn);
		const response = await handle(
			new Request('http://x/v1/messages', {
				method: 'POST',
				headers: { 'x-api-key': 'token-lokal-uji', 'content-type': 'application/json' },
				body: JSON.stringify({ model: 'muse-spark-1.3', stream: true, messages: [] })
			})
		);
		expect(await response.text()).toContain('[DONE]');
		const status = await handle(
			new Request('http://x/musang/status', {
				headers: { authorization: 'Bearer token-lokal-uji' }
			})
		);
		const body = (await status.json()) as { totals: { outputTokens: number } };
		expect(body.totals.outputTokens).toBe(9);
	});

	test('upstream error diteruskan statusnya, body besar 413, rute asing 404', async () => {
		const errFetch = (async () =>
			Response.json(
				{ error: { message: 'rate limited' } },
				{ status: 429 }
			)) as unknown as typeof fetch;
		const handle = handler(errFetch);
		const limited = await handle(
			new Request('http://x/v1/models', {
				headers: { authorization: 'Bearer token-lokal-uji' }
			})
		);
		expect(limited.status).toBe(429);
		const big = await handler(okFetch, { ...base, maxBodyBytes: 16 })(
			new Request('http://x/v1/chat/completions', {
				method: 'POST',
				headers: { authorization: 'Bearer token-lokal-uji' },
				body: JSON.stringify({
					model: 'x',
					messages: [{ role: 'user', content: 'panjang sekali' }]
				})
			})
		);
		expect(big.status).toBe(413);
		const unknown = await handle(new Request('http://x/v1/responses', { method: 'POST' }));
		expect(unknown.status).toBe(404);
	});
});
