import { json } from '@sveltejs/kit';
import { getDb, surfaceToken } from '#lib/server/application/runtime';
import { authorizeSurface, surfaceStatus } from '#lib/server/application/surface-status';
import type { RequestHandler } from './$types';

/** Read-only untuk CLI/MCP; token bearer permukaan, bukan cookie sesi. */
export const GET: RequestHandler = async ({ request }) => {
	const auth = await authorizeSurface(request.headers.get('authorization'), surfaceToken());
	const headers = { 'cache-control': 'no-store' };
	if (auth === 'not-configured') {
		return json(
			{ error: 'API permukaan belum diaktifkan: MUSANG_SURFACE_TOKEN belum diisi di server.' },
			{ status: 503, headers }
		);
	}
	if (auth !== 'ok') {
		return json(
			{ error: 'Token permukaan tidak valid.' },
			{ status: 401, headers: { ...headers, 'www-authenticate': 'Bearer' } }
		);
	}
	return json(await surfaceStatus(getDb()), { headers });
};
