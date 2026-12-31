import { json } from '@sveltejs/kit';
import { handleCheckin } from '#lib/server/application/checkin';
import { getDb } from '#lib/server/application/runtime';
import type { RequestHandler } from './$types';

/** Payload check-in versi 1 kecil; body raksasa ditolak sebelum diproses. */
const MAX_BODY_BYTES = 64 * 1024;

export const POST: RequestHandler = async ({ request }) => {
	const declaredLength = Number(request.headers.get('content-length') ?? 0);
	if (declaredLength > MAX_BODY_BYTES) {
		return json({ error: 'Body check-in terlalu besar.' }, { status: 413 });
	}
	const rawBody = await request.text();
	if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
		return json({ error: 'Body check-in terlalu besar.' }, { status: 413 });
	}
	const result = await handleCheckin(getDb(), {
		authorization: request.headers.get('authorization'),
		timestamp: request.headers.get('x-timestamp'),
		nonce: request.headers.get('x-nonce'),
		idempotencyKey: request.headers.get('idempotency-key'),
		signature: request.headers.get('x-signature'),
		rawBody
	});
	if (!result.ok) return json({ error: result.error }, { status: result.status });
	return json({ ok: true, duplicate: result.duplicate, profile: result.profileEmail });
};
