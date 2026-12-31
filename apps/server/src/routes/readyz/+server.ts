import { json } from '@sveltejs/kit';
import { readiness } from '#lib/server/application/health';
import { getDb } from '#lib/server/application/runtime';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	try {
		const { profiles } = await readiness(getDb());
		return json({ ok: true, profiles, version: '0.1.0' });
	} catch {
		return json({ ok: false }, { status: 503 });
	}
};
