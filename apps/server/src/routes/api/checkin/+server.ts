import { json } from '@sveltejs/kit';
import { handleCheckin } from '#lib/server/application/checkin';
import { getDb } from '#lib/server/db';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const result = await handleCheckin(getDb(), {
		authorization: request.headers.get('authorization'),
		timestamp: request.headers.get('x-timestamp'),
		nonce: request.headers.get('x-nonce'),
		idempotencyKey: request.headers.get('idempotency-key'),
		signature: request.headers.get('x-signature'),
		rawBody: await request.text()
	});
	if (!result.ok) return json({ error: result.error }, { status: result.status });
	return json({ ok: true, duplicate: result.duplicate, profile: result.profileEmail });
};
