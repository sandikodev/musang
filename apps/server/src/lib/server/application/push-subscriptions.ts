import { and, eq } from 'drizzle-orm';
import * as v from 'valibot';
import type { Db } from '../db';
import { base64UrlDecode } from '../push/web-push';
import * as schema from '../schema';
import { audit } from './admin';

const base64UrlField = v.pipe(
	v.string(),
	v.minLength(10),
	v.maxLength(300),
	v.regex(/^[A-Za-z0-9_-]+={0,2}$/)
);

export const PushSubscriptionSchema = v.object({
	endpoint: v.pipe(v.string(), v.url(), v.maxLength(2048)),
	keys: v.object({
		p256dh: base64UrlField,
		auth: base64UrlField
	})
});

export type PushSubscriptionInput = v.InferOutput<typeof PushSubscriptionSchema>;

function validateKeys(input: PushSubscriptionInput): void {
	const url = new URL(input.endpoint);
	const isLocalhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
	if (url.protocol !== 'https:' && !isLocalhost) {
		throw new Error('Endpoint push harus HTTPS.');
	}
	const p256dh = base64UrlDecode(input.keys.p256dh.replaceAll('=', ''));
	const auth = base64UrlDecode(input.keys.auth.replaceAll('=', ''));
	if (p256dh.length !== 65 || p256dh[0] !== 0x04) throw new Error('Kunci p256dh tidak valid.');
	if (auth.length < 16) throw new Error('Secret auth push tidak valid.');
}

export async function subscribePush(
	db: Db,
	userId: string,
	raw: unknown,
	userAgent: string | null = null
): Promise<{ id: string; created: boolean }> {
	const input = v.parse(PushSubscriptionSchema, raw);
	validateKeys(input);
	const existing = (
		await db
			.select()
			.from(schema.pushSubscriptions)
			.where(eq(schema.pushSubscriptions.endpoint, input.endpoint))
			.limit(1)
	)[0];
	const now = new Date();
	if (existing) {
		await db
			.update(schema.pushSubscriptions)
			.set({
				userId,
				p256dh: input.keys.p256dh,
				auth: input.keys.auth,
				userAgent,
				updatedAt: now
			})
			.where(eq(schema.pushSubscriptions.id, existing.id));
		return { id: existing.id, created: false };
	}
	const id = crypto.randomUUID();
	await db.insert(schema.pushSubscriptions).values({
		id,
		userId,
		endpoint: input.endpoint,
		p256dh: input.keys.p256dh,
		auth: input.keys.auth,
		userAgent,
		createdAt: now,
		updatedAt: now
	});
	await audit(db, userId, 'push-subscribed', id);
	return { id, created: true };
}

export async function unsubscribePush(
	db: Db,
	userId: string,
	rawEndpoint: unknown
): Promise<boolean> {
	const endpoint = v.parse(v.pipe(v.string(), v.url(), v.maxLength(2048)), rawEndpoint);
	const rows = await db
		.delete(schema.pushSubscriptions)
		.where(
			and(
				eq(schema.pushSubscriptions.endpoint, endpoint),
				eq(schema.pushSubscriptions.userId, userId)
			)
		)
		.returning({ id: schema.pushSubscriptions.id });
	if (rows[0]) await audit(db, userId, 'push-unsubscribed', rows[0].id);
	return rows.length > 0;
}

export async function listOwnPushSubscriptions(db: Db, userId: string) {
	const rows = await db
		.select()
		.from(schema.pushSubscriptions)
		.where(eq(schema.pushSubscriptions.userId, userId));
	return rows.map((row) => ({
		id: row.id,
		endpoint: row.endpoint,
		createdAt: row.createdAt.getTime()
	}));
}
