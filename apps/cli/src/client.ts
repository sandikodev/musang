import type { SurfaceStatus } from '@musang/core/surface';

export interface DaemonOptions {
	url: string;
	token: string | undefined;
	timeoutMs?: number;
	fetchFn?: typeof fetch | undefined;
}

export class DaemonError extends Error {}

function baseUrl(raw: string): string {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new DaemonError(`URL daemon tidak valid: ${raw}`);
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new DaemonError('URL daemon harus http:// atau https://.');
	}
	return url.toString().replace(/\/+$/, '');
}

export interface BridgePersona {
	profileId: string;
	label: string;
	name: string;
	role: string;
	skills: string[];
	presence: string;
	registered: boolean;
}

async function request(
	options: DaemonOptions,
	path: string,
	auth: boolean,
	init: { method?: string; body?: unknown; token?: string | undefined } = {}
): Promise<unknown> {
	const fetchFn = options.fetchFn ?? fetch;
	const headers: Record<string, string> = { accept: 'application/json' };
	if (auth) {
		const token = init.token ?? options.token;
		if (!token) {
			throw new DaemonError(
				'MUSANG_TOKEN belum diisi (status read-only) atau MUSANG_BRIDGE_TOKEN belum diisi (bridge). Isi token yang sama dengan nilai di server.'
			);
		}
		headers.authorization = `Bearer ${token}`;
	}
	if (init.body !== undefined) headers['content-type'] = 'application/json';
	let response: Response;
	try {
		response = await fetchFn(`${baseUrl(options.url)}${path}`, {
			method: init.method ?? 'GET',
			...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
			headers,
			signal: AbortSignal.timeout(options.timeoutMs ?? 10_000)
		});
	} catch {
		throw new DaemonError(
			`Daemon tidak terjangkau di ${options.url}. Periksa MUSANG_URL dan pastikan server Musang berjalan.`
		);
	}
	const body: unknown = await response.json().catch(() => null);
	if (!response.ok) {
		const message =
			body && typeof body === 'object' && 'error' in body
				? String((body as { error: unknown }).error)
				: `Daemon menjawab HTTP ${response.status}.`;
		throw new DaemonError(message);
	}
	return body;
}

export async function fetchStatus(options: DaemonOptions): Promise<SurfaceStatus> {
	return (await request(options, '/api/v1/status', true)) as SurfaceStatus;
}

export async function fetchHealth(options: DaemonOptions): Promise<boolean> {
	const body = (await request(options, '/healthz', false)) as { ok?: unknown };
	return body.ok === true;
}

export async function fetchPersonas(
	options: DaemonOptions,
	bridgeToken: string | undefined
): Promise<BridgePersona[]> {
	const body = (await request(options, '/api/v1/personas', true, {
		token: bridgeToken
	})) as { personas: BridgePersona[] };
	return body.personas;
}

export async function fetchInbox(
	options: DaemonOptions,
	bridgeToken: string | undefined,
	profileId: string
): Promise<unknown> {
	return request(options, `/api/v1/inbox?profileId=${encodeURIComponent(profileId)}`, true, {
		token: bridgeToken
	});
}

export async function postBridge(
	options: DaemonOptions,
	bridgeToken: string | undefined,
	path: string,
	body: unknown
): Promise<unknown> {
	return request(options, path, true, { method: 'POST', body, token: bridgeToken });
}
