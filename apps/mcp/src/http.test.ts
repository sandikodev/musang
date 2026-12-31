import { describe, expect, test } from 'bun:test';
import { createMcpHttpHandler, mcpHttpConfigFromEnv, serveMcpHttp } from './http';

const TOKEN = 'token-mcp-http-uji-minimal-32-karakter';
const statusBody = {
	version: 1,
	generatedAt: '2026-12-31T12:00:00.000Z',
	accounts: [],
	bestAccount: { label: 'inti', remainingPercent: 90, resetAt: null },
	counts: { total: 1, withData: 1, stale: 0, critical: 0 }
};
const fetchFn = (async () => Response.json(statusBody)) as unknown as typeof fetch;
const mcp = { url: 'http://127.0.0.1:3000', token: 'token-permukaan-uji', fetchFn };

function post(body: unknown, headers: Record<string, string> = {}): Request {
	return new Request('http://127.0.0.1:8788/mcp', {
		method: 'POST',
		headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}`, ...headers },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
}

describe('mcpHttpConfigFromEnv', () => {
	test('default loopback 8788; non-loopback dan token pendek ditolak', () => {
		const config = mcpHttpConfigFromEnv({});
		expect(config.host).toBe('127.0.0.1');
		expect(config.port).toBe(8788);
		expect(config.token).toBe('');
		expect(() => mcpHttpConfigFromEnv({ MUSANG_MCP_HTTP_HOST: '0.0.0.0' })).toThrow(
			'bukan loopback'
		);
		expect(() => mcpHttpConfigFromEnv({ MUSANG_MCP_HTTP_TOKEN: 'pendek' })).toThrow('minimal 32');
		expect(mcpHttpConfigFromEnv({ MUSANG_MCP_HTTP_TOKEN: TOKEN }).token).toBe(TOKEN);
	});
});

describe('MCP Streamable HTTP handler', () => {
	test('tanpa token server 503, token salah/kosong 401, semua no-store', async () => {
		const unconfigured = createMcpHttpHandler({ mcp, httpToken: '' });
		const refused = await unconfigured(post({ jsonrpc: '2.0', id: 1, method: 'ping' }));
		expect(refused.status).toBe(503);
		expect(refused.headers.get('cache-control')).toBe('no-store');

		const handle = createMcpHttpHandler({ mcp, httpToken: TOKEN });
		const wrong = await handle(
			post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { authorization: 'Bearer salah' })
		);
		expect(wrong.status).toBe(401);
		expect(wrong.headers.get('www-authenticate')).toContain('Bearer');
		const missing = await handle(
			new Request('http://127.0.0.1:8788/mcp', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{}'
			})
		);
		expect(missing.status).toBe(401);
	});

	test('tools sama dengan stdio: initialize, tools/list, tools/call, notifikasi 202', async () => {
		const handle = createMcpHttpHandler({ mcp, httpToken: TOKEN });
		const init = await handle(
			post({
				jsonrpc: '2.0',
				id: 1,
				method: 'initialize',
				params: { protocolVersion: '2025-06-18' }
			})
		);
		expect(init.status).toBe(200);
		expect(init.headers.get('cache-control')).toBe('no-store');
		const initBody = (await init.json()) as { result: { serverInfo: { name: string } } };
		expect(initBody.result.serverInfo.name).toBe('musang');

		const list = await handle(post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }));
		const listBody = (await list.json()) as { result: { tools: { name: string }[] } };
		expect(listBody.result.tools.map((tool) => tool.name)).toContain('best_account');

		const call = await handle(
			post({
				jsonrpc: '2.0',
				id: 3,
				method: 'tools/call',
				params: { name: 'best_account', arguments: {} }
			})
		);
		expect(await call.text()).toContain('inti');

		const notification = await handle(
			post({ jsonrpc: '2.0', method: 'notifications/initialized' })
		);
		expect(notification.status).toBe(202);
		expect(await notification.text()).toBe('');
	});

	test('GET 405, path asing 404, content-type salah 415, body besar 413, origin asing 403', async () => {
		const handle = createMcpHttpHandler({ mcp, httpToken: TOKEN, maxBodyBytes: 64 });
		expect((await handle(new Request('http://127.0.0.1:8788/mcp'))).status).toBe(405);
		expect(
			(await handle(new Request('http://127.0.0.1:8788/lain', { method: 'POST' }))).status
		).toBe(404);
		const wrongType = await handle(post('{}', { 'content-type': 'text/plain' }));
		expect(wrongType.status).toBe(415);
		const big = await handle(
			post({ jsonrpc: '2.0', id: 1, method: 'ping', padding: 'x'.repeat(80) })
		);
		expect(big.status).toBe(413);
		const evilOrigin = await handle(
			post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://jahat.contoh' })
		);
		expect(evilOrigin.status).toBe(403);
		const health = await handle(new Request('http://127.0.0.1:8788/healthz'));
		expect(health.status).toBe(200);
		expect(await health.text()).not.toContain(TOKEN);
	});

	test('host asing (DNS-rebinding) 403 walau token benar; JSON null tidak crash', async () => {
		const handle = createMcpHttpHandler({ mcp, httpToken: TOKEN });
		const rebound = await handle(
			new Request('http://jahat.contoh:8788/mcp', {
				method: 'POST',
				headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
				body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })
			})
		);
		expect(rebound.status).toBe(403);
		const nul = await handle(post('null'));
		expect(nul.status).toBe(200);
		expect(await nul.text()).toContain('Invalid Request');
	});

	test('body streaming tanpa content-length tetap kena cap', async () => {
		const handle = createMcpHttpHandler({ mcp, httpToken: TOKEN, maxBodyBytes: 64 });
		const stream = new ReadableStream({
			start(controller) {
				controller.enqueue(new TextEncoder().encode('x'.repeat(40)));
				controller.enqueue(new TextEncoder().encode('y'.repeat(40)));
				controller.close();
			}
		});
		const response = await handle(
			new Request('http://127.0.0.1:8788/mcp', {
				method: 'POST',
				headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
				body: stream
			})
		);
		expect(response.status).toBe(413);
	});

	test('serve nyata loopback port efemeral menjawab POST /mcp; bind publik ditolak', async () => {
		expect(() =>
			serveMcpHttp(mcp, { host: '0.0.0.0', port: 0, token: TOKEN, maxBodyBytes: 4096 })
		).toThrow('bukan loopback');
		const server = serveMcpHttp(mcp, {
			host: '127.0.0.1',
			port: 0,
			token: TOKEN,
			maxBodyBytes: 4096
		});
		try {
			const response = await fetch(`http://127.0.0.1:${server.port}/mcp`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
				body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/list' })
			});
			expect(response.status).toBe(200);
			expect(await response.text()).toContain('musang_status');
		} finally {
			await server.stop(true);
		}
	});
});
