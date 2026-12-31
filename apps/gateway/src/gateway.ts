// LLM gateway Musang (ADR 0008 tahap 3): data-plane terpisah yang hanya
// meneruskan ke Meta Model API resmi dengan API key PAYG milik pengguna
// sendiri. Tidak ada pooling/rotasi kredensial langganan, cookie sesi, atau
// sidecar pihak ketiga. Default loopback; bind publik butuh opt-in eksplisit.

export const UPSTREAM_BASE = 'https://api.meta.ai/v1';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);
const ALLOWED_ROUTES = new Map<string, string>([
	['GET /v1/models', '/models'],
	['POST /v1/chat/completions', '/chat/completions'],
	['POST /v1/messages', '/messages']
]);

export interface GatewayConfig {
	host: string;
	port: number;
	modelApiKey: string;
	gatewayToken: string;
	allowPublic: boolean;
	maxBodyBytes: number;
	timeoutMs: number;
}

export interface UsageRecord {
	at: string;
	path: string;
	model: string | null;
	status: number;
	latencyMs: number;
	inputTokens: number | null;
	outputTokens: number | null;
}

export interface GatewayOptions {
	config: GatewayConfig;
	// Hanya untuk test stub lokal; main.ts selalu memakai UPSTREAM_BASE resmi.
	upstreamBase?: string;
	fetchFn?: typeof fetch;
	log?: (line: string) => void;
}

export function configFromEnv(env: Record<string, string | undefined>): GatewayConfig {
	const host = env.MUSANG_GATEWAY_HOST?.trim() || '127.0.0.1';
	const allowPublic = env.MUSANG_GATEWAY_ALLOW_PUBLIC === '1';
	if (!LOOPBACK_HOSTS.has(host) && !allowPublic) {
		throw new Error(
			`MUSANG_GATEWAY_HOST=${host} bukan loopback. Gateway hanya untuk pemakaian sendiri; ` +
				'bila benar-benar paham risikonya, set MUSANG_GATEWAY_ALLOW_PUBLIC=1.'
		);
	}
	const port = Number(env.MUSANG_GATEWAY_PORT ?? '8787');
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error('MUSANG_GATEWAY_PORT harus bilangan 1-65535.');
	}
	const maxBodyBytes = Number(env.MUSANG_GATEWAY_MAX_BODY_BYTES ?? String(4 * 1024 * 1024));
	if (!Number.isInteger(maxBodyBytes) || maxBodyBytes < 1024) {
		throw new Error('MUSANG_GATEWAY_MAX_BODY_BYTES tidak valid.');
	}
	const timeoutMs = Number(env.MUSANG_GATEWAY_TIMEOUT_MS ?? '180000');
	if (!Number.isInteger(timeoutMs) || timeoutMs < 1000) {
		throw new Error('MUSANG_GATEWAY_TIMEOUT_MS tidak valid.');
	}
	return {
		host,
		port,
		modelApiKey: env.MUSANG_MODEL_API_KEY?.trim() ?? '',
		gatewayToken: env.MUSANG_GATEWAY_TOKEN?.trim() ?? '',
		allowPublic,
		maxBodyBytes,
		timeoutMs
	};
}

// Perbandingan constant-time atas hash SHA-256 agar panjang token tidak bocor
// lewat waktu dan tidak ada jalan pintas string biasa.
export async function tokenMatches(provided: string, expected: string): Promise<boolean> {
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

function jsonError(status: number, message: string): Response {
	return Response.json(
		{ error: { message, type: 'musang_gateway_error' } },
		{ status, headers: { 'cache-control': 'no-store' } }
	);
}

function usageFrom(value: unknown): { input: number | null; output: number | null } {
	if (!value || typeof value !== 'object') return { input: null, output: null };
	const usage = (value as { usage?: unknown }).usage;
	if (!usage || typeof usage !== 'object') return { input: null, output: null };
	const record = usage as Record<string, unknown>;
	const input = record.prompt_tokens ?? record.input_tokens;
	const output = record.completion_tokens ?? record.output_tokens;
	return {
		input: typeof input === 'number' ? input : null,
		output: typeof output === 'number' ? output : null
	};
}

export function createGatewayHandler(options: GatewayOptions) {
	const { config } = options;
	const upstreamBase = (options.upstreamBase ?? UPSTREAM_BASE).replace(/\/+$/, '');
	const fetchFn = options.fetchFn ?? fetch;
	const log = options.log ?? ((line: string) => console.error(line));
	const records: UsageRecord[] = [];

	function record(entry: UsageRecord): void {
		records.push(entry);
		if (records.length > 100) records.shift();
		// Log terstruktur tanpa isi prompt, tanpa key/token, tanpa header klien.
		log(JSON.stringify({ event: 'gateway_request', ...entry }));
	}

	async function authorized(request: Request): Promise<boolean> {
		const header = request.headers.get('authorization') ?? '';
		const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
		// Harness Anthropic memakai x-api-key; terima sebagai token lokal juga.
		const provided = bearer || (request.headers.get('x-api-key') ?? '').trim();
		return tokenMatches(provided, config.gatewayToken);
	}

	return async function handle(request: Request): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === '/healthz' && request.method === 'GET') {
			return Response.json(
				{ ok: true, service: 'musang-gateway', configured: Boolean(config.modelApiKey) },
				{ headers: { 'cache-control': 'no-store' } }
			);
		}
		if (url.pathname === '/musang/status' && request.method === 'GET') {
			if (!config.gatewayToken) {
				return jsonError(503, 'MUSANG_GATEWAY_TOKEN belum diisi; gateway menolak melayani.');
			}
			if (!(await authorized(request))) return jsonError(401, 'Token gateway lokal tidak valid.');
			const totals = records.reduce(
				(acc, entry) => ({
					requests: acc.requests + 1,
					inputTokens: acc.inputTokens + (entry.inputTokens ?? 0),
					outputTokens: acc.outputTokens + (entry.outputTokens ?? 0)
				}),
				{ requests: 0, inputTokens: 0, outputTokens: 0 }
			);
			return Response.json(
				{
					ok: true,
					upstream: 'api.meta.ai',
					configured: Boolean(config.modelApiKey),
					host: config.host,
					port: config.port,
					totals,
					recent: records.slice(-20)
				},
				{ headers: { 'cache-control': 'no-store' } }
			);
		}

		const upstreamPath = ALLOWED_ROUTES.get(`${request.method} ${url.pathname}`);
		if (!upstreamPath) return jsonError(404, 'Endpoint gateway tidak dikenal.');
		if (!config.gatewayToken) {
			return jsonError(503, 'MUSANG_GATEWAY_TOKEN belum diisi; gateway menolak melayani.');
		}
		if (!(await authorized(request))) return jsonError(401, 'Token gateway lokal tidak valid.');
		if (!config.modelApiKey) {
			return jsonError(
				503,
				'MUSANG_MODEL_API_KEY belum diisi. Gateway hanya memakai Meta Model API key PAYG milik sendiri.'
			);
		}

		let body: Uint8Array | undefined;
		let model: string | null = null;
		if (request.method === 'POST') {
			const declared = Number(request.headers.get('content-length') ?? '0');
			if (declared > config.maxBodyBytes) return jsonError(413, 'Body permintaan terlalu besar.');
			const buffer = await request.arrayBuffer();
			if (buffer.byteLength > config.maxBodyBytes) {
				return jsonError(413, 'Body permintaan terlalu besar.');
			}
			body = new Uint8Array(buffer);
			try {
				const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
				if (parsed && typeof parsed === 'object' && 'model' in parsed) {
					model = String((parsed as { model: unknown }).model).slice(0, 120);
				}
			} catch {
				return jsonError(400, 'Body harus JSON valid.');
			}
		}

		// Header diteruskan selektif: cookie dan authorization/x-api-key klien
		// tidak pernah sampai upstream; yang dipakai key server sendiri.
		const headers: Record<string, string> = {
			authorization: `Bearer ${config.modelApiKey}`,
			accept: request.headers.get('accept') ?? 'application/json'
		};
		if (body) headers['content-type'] = 'application/json';
		for (const name of ['anthropic-version', 'anthropic-beta']) {
			const value = request.headers.get(name);
			if (value) headers[name] = value;
		}

		const started = Date.now();
		let upstream: Response;
		try {
			upstream = await fetchFn(`${upstreamBase}${upstreamPath}`, {
				method: request.method,
				headers,
				...(body ? { body } : {}),
				signal: AbortSignal.timeout(config.timeoutMs),
				redirect: 'error'
			});
		} catch {
			record({
				at: new Date().toISOString(),
				path: url.pathname,
				model,
				status: 502,
				latencyMs: Date.now() - started,
				inputTokens: null,
				outputTokens: null
			});
			return jsonError(502, 'Meta Model API tidak terjangkau dari gateway.');
		}

		const responseHeaders = new Headers({ 'cache-control': 'no-store' });
		for (const name of ['content-type', 'retry-after', 'x-request-id']) {
			const value = upstream.headers.get(name);
			if (value) responseHeaders.set(name, value);
		}
		const contentType = upstream.headers.get('content-type') ?? '';
		const isStream = contentType.includes('text/event-stream');

		if (!upstream.body || !isStream) {
			const text = await upstream.text();
			let usage = { input: null as number | null, output: null as number | null };
			try {
				usage = usageFrom(JSON.parse(text) as unknown);
			} catch {
				// Body non-JSON diteruskan apa adanya; usage tidak dicatat.
			}
			record({
				at: new Date().toISOString(),
				path: url.pathname,
				model,
				status: upstream.status,
				latencyMs: Date.now() - started,
				inputTokens: usage.input,
				outputTokens: usage.output
			});
			return new Response(text, { status: upstream.status, headers: responseHeaders });
		}

		// Streaming diteruskan chunk demi chunk; usage dipungut dari baris SSE
		// tanpa menyimpan isi prompt/respons.
		let inputTokens: number | null = null;
		let outputTokens: number | null = null;
		let pending = '';
		const decoder = new TextDecoder();
		const transform = new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				pending += decoder.decode(chunk, { stream: true });
				const lines = pending.split('\n');
				pending = lines.pop() ?? '';
				for (const line of lines) {
					const trimmed = line.trim();
					if (!trimmed.startsWith('data:')) continue;
					const payload = trimmed.slice(5).trim();
					if (!payload || payload === '[DONE]') continue;
					try {
						const parsed: unknown = JSON.parse(payload);
						const usage = usageFrom(parsed);
						if (usage.input !== null) inputTokens = usage.input;
						if (usage.output !== null) outputTokens = usage.output;
						const message = (parsed as { message?: unknown }).message;
						const nested = usageFrom(message);
						if (nested.input !== null) inputTokens = nested.input;
						if (nested.output !== null) outputTokens = nested.output;
					} catch {
						// Baris SSE bukan JSON diabaikan untuk pencatatan usage.
					}
				}
				controller.enqueue(chunk);
			},
			flush() {
				record({
					at: new Date().toISOString(),
					path: url.pathname,
					model,
					status: upstream.status,
					latencyMs: Date.now() - started,
					inputTokens,
					outputTokens
				});
			}
		});
		return new Response(upstream.body.pipeThrough(transform), {
			status: upstream.status,
			headers: responseHeaders
		});
	};
}

export function serveGateway(options: GatewayOptions) {
	const { config } = options;
	if (config.allowPublic && !LOOPBACK_HOSTS.has(config.host)) {
		console.error(
			'PERINGATAN: gateway bind non-loopback atas opt-in MUSANG_GATEWAY_ALLOW_PUBLIC=1. ' +
				'Gateway ini untuk pemakaian sendiri dengan key PAYG sendiri, bukan layanan publik pihak ketiga.'
		);
	}
	return Bun.serve({
		hostname: config.host,
		port: config.port,
		fetch: createGatewayHandler(options)
	});
}
