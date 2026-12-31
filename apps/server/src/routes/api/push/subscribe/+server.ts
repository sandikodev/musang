import { error, json } from '@sveltejs/kit';
import { subscribePush, unsubscribePush } from '#lib/server/application/push-subscriptions';
import { getDb } from '#lib/server/application/runtime';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Harus masuk dulu.');
	const body: unknown = await request.json().catch(() => null);
	try {
		const result = await subscribePush(
			getDb(),
			locals.user.id,
			body,
			request.headers.get('user-agent')
		);
		return json({ ok: true, created: result.created });
	} catch (cause) {
		error(400, cause instanceof Error ? cause.message : 'Subscription tidak valid.');
	}
};

export const DELETE: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Harus masuk dulu.');
	const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
	try {
		const removed = await unsubscribePush(getDb(), locals.user.id, body?.endpoint);
		return json({ ok: true, removed });
	} catch (cause) {
		error(400, cause instanceof Error ? cause.message : 'Endpoint tidak valid.');
	}
};
