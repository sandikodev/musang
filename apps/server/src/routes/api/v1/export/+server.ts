import { json } from '@sveltejs/kit';
import { exportHistory, historyToCsv } from '#lib/server/application/export-history';
import { getDb, surfaceToken } from '#lib/server/application/runtime';
import { authorizeSurface } from '#lib/server/application/surface-status';
import type { RequestHandler } from './$types';

/**
 * Export riwayat kuota read-only: ?format=json|csv&days=30.
 * Token permukaan yang sama dengan /api/v1/status; label saja.
 */
export const GET: RequestHandler = async ({ request, url }) => {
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
	const format = url.searchParams.get('format') ?? 'json';
	const days = Number(url.searchParams.get('days') ?? 30);
	const data = await exportHistory(getDb(), Number.isFinite(days) ? days : 30);
	if (format === 'csv') {
		return new Response(historyToCsv(data.rows), {
			headers: {
				...headers,
				'content-type': 'text/csv; charset=utf-8',
				'content-disposition': 'attachment; filename="musang-riwayat-kuota.csv"'
			}
		});
	}
	if (format !== 'json') {
		return json({ error: 'format harus json atau csv.' }, { status: 422, headers });
	}
	return json(data, { headers });
};
