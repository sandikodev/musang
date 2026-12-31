import { json } from '@sveltejs/kit';
import { getSqlite } from '#lib/server/db';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => {
	try {
		const row = getSqlite().query('SELECT COUNT(*) AS total FROM monitored_profiles').get() as {
			total: number;
		};
		return json({ ok: true, profiles: row.total, version: '0.1.0' });
	} catch {
		return json({ ok: false }, { status: 503 });
	}
};
