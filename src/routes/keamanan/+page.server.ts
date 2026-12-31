import { redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { listOwnPushSubscriptions } from '#lib/server/application/push-subscriptions';
import { getDb } from '#lib/server/db';
import { env } from '#lib/server/env';
import * as schema from '#lib/server/schema';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	if (!locals.user) redirect(303, '/login');
	setHeaders({ 'cache-control': 'no-store' });
	const db = getDb();
	const passkeys = await db
		.select()
		.from(schema.passkey)
		.where(eq(schema.passkey.userId, locals.user.id));
	const users = await db
		.select()
		.from(schema.user)
		.where(eq(schema.user.id, locals.user.id))
		.limit(1);
	const subscriptions = await listOwnPushSubscriptions(db, locals.user.id);
	return {
		email: locals.user.email,
		twoFactorEnabled: users[0]?.twoFactorEnabled === true,
		passkeys: passkeys.map((row) => ({
			id: row.id,
			name: row.name ?? 'Passkey',
			deviceType: row.deviceType,
			backedUp: row.backedUp,
			createdAt: row.createdAt?.getTime() ?? null
		})),
		vapidPublicKey: env().VAPID_PUBLIC_KEY ?? null,
		pushSubscriptions: subscriptions
	};
};
