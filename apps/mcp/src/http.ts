import { handleLine, type McpOptions } from './server';

/**
 * Transport Streamable HTTP untuk MCP Musang (ADR 0008): satu endpoint
 * POST /mcp berisi pesan JSON-RPC yang sama persis dengan stdio (tools
 * tidak diduplikasi; handleLine adalah satu-satunya dispatcher).
 *
 * Batas keamanan transport ini:
 * - bind loopback saja (127.0.0.1/::1/localhost); host non-loopback
 *   ditolak saat konfigurasi DAN saat serve, tanpa opt-in publik —
 *   remote MCP butuh OAuth (ADR 0008), bukan token statis terekspos.
 * - token per klien dari env MUSANG_MCP_HTTP_TOKEN, minimal 32 karakter,
 *   dibandingkan constant-time atas hash SHA-256. Tanpa token (atau token
 *   terlalu pendek) endpoint menjawab 503; token salah 401. Token ini
 *   hanya membuka transport; tool status/bridge tetap butuh token
 *   permukaan/bridge masing-masing ke daemon.
 * - body dibatasi saat streaming (bukan dibaca penuh dulu), respons selalu
 *   no-store, Host dan Origin non-loopback ditolak (anti DNS-rebinding
 *   dari halaman web lokal).
 * - stateless: tanpa sesi/SSE; GET/DELETE /mcp menjawab 405, notifikasi
 *   JSON-RPC menjawab 202 tanpa body, sesuai Streamable HTTP.
 */

export const MCP_HTTP_DEFAULT_PORT = 8788;
export const MCP_HTTP_MIN_TOKEN_LENGTH = 32;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);
const DEFAULT_MAX_BODY_BYTES = 256 * 1024;
const MAX_BODY_BYTES_CEILING = 16 * 1024 * 1024;

export interface McpHttpConfig {
	host: string;
	port: number;
	token: string;
	maxBodyBytes: number;
}

export function mcpHttpConfigFromEnv(env: Record<string, string | undefined>): McpHttpConfig {
	const host = env.MUSANG_MCP_HTTP_HOST?.trim() || '127.0.0.1';
	if (!LOOPBACK_HOSTS.has(host)) {
		throw new Error(
			`MUSANG_MCP_HTTP_HOST=${host} bukan loopback. MCP HTTP Musang hanya loopback; ` +
				'akses remote butuh OAuth, bukan bind publik dengan token statis.'
		);
	}
	const port = Number(env.MUSANG_MCP_HTTP_PORT ?? String(MCP_HTTP_DEFAULT_PORT));
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error('MUSANG_MCP_HTTP_PORT harus bilangan 1-65535.');
	}
	const token = env.MUSANG_MCP_HTTP_TOKEN?.trim() ?? '';
	if (token && token.length < MCP_HTTP_MIN_TOKEN_LENGTH) {
		throw new Error(
			`MUSANG_MCP_HTTP_TOKEN minimal ${MCP_HTTP_MIN_TOKEN_LENGTH} karakter; buat acak kuat.`
		);
	}
	const maxBodyBytes = Number(env.MUSANG_MCP_HTTP_MAX_BODY_BYTES ?? String(DEFAULT_MAX_BODY_BYTES));
	if (
		!Number.isInteger(maxBodyBytes) ||
		maxBodyBytes < 1024 ||
		maxBodyBytes > MAX_BODY_BYTES_CEILING
	) {
		throw new Error('MUSANG_MCP_HTTP_MAX_BODY_BYTES tidak valid (1024 sampai 16 MiB).');
	}
	return { host, port, token, maxBodyBytes };
}

/** Perbandingan constant-time atas hash agar panjang token tidak bocor. */
export async function mcpHttpTokenMatches(provided: string, expected: string): Promise<boolean> {
	if (!provided || !expected) return false;
	const encoder = new TextEncoder();
	const [a, b] = await Promise.all([
		crypto.subtle.digest('SHA-256', encoder.encode(provided)),
		crypto.subtle.digest('SHA-256', encoder.encode(expected))
	]);
	const left = new Uint8Array(a);
	const right = new Uint8Array(b);
	let diff = 0;
	for (let i = 0; i < left.length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
	return diff === 0;
}

function jsonError(status: number, message: string, extraHeaders: Record<string, string> = {}) {
	return Response.json(
		{ jsonrpc: '2.0', id: null, error: { code: -32000, message } },
		{ status, headers: { 'cache-control': 'no-store', ...extraHeaders } }
	);
}

function originAllowed(request: Request): boolean {
	const origin = request.headers.get('origin');
	if (!origin) return true;
	try {
		const url = new URL(origin);
		return LOOPBACK_HOSTS.has(url.hostname);
	} catch {
		return false;
	}
}

export interface McpHttpHandlerOptions {
	/** Opsi dispatcher yang sama dengan stdio (daemon URL + token permukaan/bridge). */
	mcp: McpOptions;
	/** Token transport per klien; kosong/pendek = endpoint menolak (503). */
	httpToken: string;
	maxBodyBytes?: number;
}

export function createMcpHttpHandler(options: McpHttpHandlerOptions) {
	const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
	return async function handle(request: Request): Promise<Response> {
		const url = new URL(request.url);
		// Host asing = kemungkinan DNS-rebinding ke loopback; token saja
		// tidak cukup jadi satu-satunya lapis.
		if (!LOOPBACK_HOSTS.has(url.hostname)) {
			return jsonError(403, 'Host non-loopback ditolak.');
		}
		if (url.pathname === '/healthz' && request.method === 'GET') {
			if (!originAllowed(request)) return jsonError(403, 'Origin non-loopback ditolak.');
			return Response.json(
				{
					ok: true,
					service: 'musang-mcp',
					configured: options.httpToken.length >= MCP_HTTP_MIN_TOKEN_LENGTH
				},
				{ headers: { 'cache-control': 'no-store' } }
			);
		}
		if (url.pathname !== '/mcp')
			return jsonError(404, 'Endpoint MCP tidak dikenal; pakai POST /mcp.');
		if (request.method !== 'POST') {
			return jsonError(405, 'MCP HTTP Musang stateless: hanya POST /mcp.', { allow: 'POST' });
		}
		if (!originAllowed(request)) return jsonError(403, 'Origin non-loopback ditolak.');
		if (options.httpToken.length < MCP_HTTP_MIN_TOKEN_LENGTH) {
			return jsonError(
				503,
				'MUSANG_MCP_HTTP_TOKEN belum diisi (minimal 32 karakter); MCP HTTP menolak melayani.'
			);
		}
		const header = request.headers.get('authorization') ?? '';
		const provided = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
		if (!(await mcpHttpTokenMatches(provided, options.httpToken))) {
			return jsonError(401, 'Token MCP HTTP tidak valid.', {
				'www-authenticate': 'Bearer realm="musang-mcp"'
			});
		}
		const accept = request.headers.get('accept');
		if (accept && !accept.includes('application/json') && !accept.includes('*/*')) {
			return jsonError(406, 'Accept harus mencakup application/json.');
		}
		const contentType = request.headers.get('content-type') ?? '';
		if (!contentType.toLowerCase().startsWith('application/json')) {
			return jsonError(415, 'Content-Type harus application/json.');
		}
		const declared = Number(request.headers.get('content-length') ?? '0');
		if (declared > maxBodyBytes) return jsonError(413, 'Body permintaan terlalu besar.');
		// Baca streaming dengan cap: content-length bisa absen/bohong
		// (chunked), jadi jangan arrayBuffer() penuh sebelum memeriksa.
		const chunks: Uint8Array[] = [];
		let total = 0;
		if (request.body) {
			const reader = request.body.getReader();
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				total += value.byteLength;
				if (total > maxBodyBytes) {
					await reader.cancel().catch(() => {});
					return jsonError(413, 'Body permintaan terlalu besar.');
				}
				chunks.push(value);
			}
		}
		const buffer = new Uint8Array(total);
		let offset = 0;
		for (const chunk of chunks) {
			buffer.set(chunk, offset);
			offset += chunk.byteLength;
		}
		let response: string | null;
		try {
			response = await handleLine(new TextDecoder().decode(buffer), options.mcp);
		} catch {
			return jsonError(500, 'MCP gagal memproses permintaan.');
		}
		if (response === null) {
			// Notifikasi JSON-RPC: diterima tanpa body (Streamable HTTP).
			return new Response(null, { status: 202, headers: { 'cache-control': 'no-store' } });
		}
		return new Response(response, {
			status: 200,
			headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
		});
	};
}

export function serveMcpHttp(mcp: McpOptions, config: McpHttpConfig) {
	if (!LOOPBACK_HOSTS.has(config.host)) {
		throw new Error(`Host MCP HTTP ${config.host} bukan loopback; menolak bind.`);
	}
	return Bun.serve({
		hostname: config.host,
		port: config.port,
		maxRequestBodySize: config.maxBodyBytes,
		fetch: createMcpHttpHandler({ mcp, httpToken: config.token, maxBodyBytes: config.maxBodyBytes })
	});
}
