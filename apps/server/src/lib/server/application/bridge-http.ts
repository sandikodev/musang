import { json } from '@sveltejs/kit';
import { authorizeBridge, BridgeError } from '#lib/server/application/bridge';
import { bridgeToken } from '#lib/server/application/runtime';

export const headers = { 'cache-control': 'no-store' };

export async function requireBridge(request: Request): Promise<Response | null> {
	const auth = await authorizeBridge(request.headers.get('authorization'), bridgeToken());
	if (auth === 'not-configured') {
		return json(
			{ error: 'API bridge belum diaktifkan: MUSANG_BRIDGE_TOKEN belum diisi di server.' },
			{ status: 503, headers }
		);
	}
	if (auth !== 'ok') {
		return json(
			{ error: 'Token bridge tidak valid.' },
			{ status: 401, headers: { ...headers, 'www-authenticate': 'Bearer' } }
		);
	}
	return null;
}

export function bridgeFailure(cause: unknown): Response {
	if (cause instanceof BridgeError) {
		return json({ error: cause.message }, { status: cause.status, headers });
	}
	return json({ error: 'Permintaan bridge tidak valid.' }, { status: 400, headers });
}

export async function readJson(request: Request): Promise<unknown> {
	const text = await request.text();
	if (text.length > 32_768) throw new BridgeError(413, 'Payload bridge terlalu besar.');
	try {
		return JSON.parse(text) as unknown;
	} catch {
		throw new BridgeError(400, 'Body harus JSON.');
	}
}
