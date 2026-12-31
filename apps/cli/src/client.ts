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

async function request(options: DaemonOptions, path: string, auth: boolean): Promise<unknown> {
	const fetchFn = options.fetchFn ?? fetch;
	const headers: Record<string, string> = { accept: 'application/json' };
	if (auth) {
		if (!options.token) {
			throw new DaemonError(
				'MUSANG_TOKEN belum diisi. Isi token permukaan yang sama dengan MUSANG_SURFACE_TOKEN di server.'
			);
		}
		headers.authorization = `Bearer ${options.token}`;
	}
	let response: Response;
	try {
		response = await fetchFn(`${baseUrl(options.url)}${path}`, {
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
