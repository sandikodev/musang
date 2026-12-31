import { describe, expect, test } from 'bun:test';
import { signCheckin } from '@musang/core/pairing';
import type { ProfileSnapshot } from '@musang/core/quota';
import { eq } from 'drizzle-orm';
import { createDb, type Db } from '../db';
import { migrate } from '../migrate';
import { base64UrlEncode, generateVapidKeys, sendWebPush } from '../push/web-push';
import * as schema from '../schema';
import { evaluateAlerts } from './alerts';
import { handleCheckin } from './checkin';
import { createPairingToken } from './invites-tokens';
import { processOutbox } from './outbox';
import { addProfilesByEmail, countWatchLinks, ensureMutualWatch, listProfiles } from './profiles';
import { subscribePush } from './push-subscriptions';

process.env.BETTER_AUTH_SECRET = 'test-secret-minimal-32-karakter-123456';
process.env.SETUP_TOKEN = 'test-setup-token-1234';
process.env.PAIRING_MASTER_SECRET = 'test-pairing-master-secret-32-karakter';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';

function makeDb() {
	const created = createDb(':memory:');
	migrate(created.sqlite);
	return created;
}

async function seedProfile(db: Db, email = 'satu@contoh.id'): Promise<string> {
	await addProfilesByEmail(db, [email]);
	const rows = await db
		.select()
		.from(schema.monitoredProfiles)
		.where(eq(schema.monitoredProfiles.email, email));
	return rows[0]?.id ?? '';
}

async function seedUser(db: Db, id: string, role = 'admin'): Promise<void> {
	const now = new Date();
	await db.insert(schema.user).values({
		id,
		name: id,
		email: `${id}@contoh.id`,
		role,
		createdAt: now,
		updatedAt: now
	});
}

async function checkinRequest(
	db: Db,
	email: string,
	overrides: {
		nonce?: string;
		idempotencyKey?: string;
		usedPercent?: number;
		recordedAt?: string;
		now?: number;
	} = {}
) {
	const token = await createPairingToken(db, email);
	const secret = token.split('_')[2] ?? '';
	const now = overrides.now ?? Date.now();
	const rawBody = JSON.stringify({
		version: 1,
		usedPercent: overrides.usedPercent ?? 50,
		...(overrides.recordedAt ? { recordedAt: overrides.recordedAt } : {})
	});
	const base = {
		authorization: `Bearer ${token}`,
		timestamp: String(now),
		nonce: overrides.nonce ?? 'nonce-1',
		idempotencyKey: overrides.idempotencyKey ?? 'idem-1',
		rawBody
	};
	const signature = await signCheckin(secret, {
		timestamp: base.timestamp,
		nonce: base.nonce,
		idempotencyKey: base.idempotencyKey,
		rawBody
	});
	return { request: { ...base, signature }, now, token };
}

function kritisSnapshot(profileId: string, now: number): ProfileSnapshot {
	return {
		profileId,
		email: 'satu@contoh.id',
		label: 'satu',
		plan: null,
		claimed: true,
		usedPercent: 99,
		resetAt: null,
		lastSeenAt: now,
		status: 'siap',
		currentTask: null
	};
}

describe('S7 H1/H2 checkin atomik dan race', () => {
	test('H1 kegagalan di tengah write tidak meninggalkan parsial; retry sukses', async () => {
		const { db, sqlite } = makeDb();
		await seedProfile(db);
		const { request, now } = await checkinRequest(db, 'satu@contoh.id');
		sqlite.exec(
			"CREATE TRIGGER gagal_snapshot BEFORE INSERT ON quota_snapshots BEGIN SELECT RAISE(ABORT, 'injeksi gagal'); END"
		);
		const failed = await handleCheckin(db, request, now);
		expect(failed.ok).toBe(false);
		if (!failed.ok) expect(failed.status).toBe(500);
		expect(await db.select().from(schema.checkins)).toHaveLength(0);
		expect(await db.select().from(schema.quotaSnapshots)).toHaveLength(0);
		expect(await db.select().from(schema.activityEvents)).toHaveLength(0);
		const profile = (await db.select().from(schema.monitoredProfiles))[0];
		expect(profile?.lastSeenAt).toBeNull();

		sqlite.exec('DROP TRIGGER gagal_snapshot');
		const retry = await handleCheckin(db, request, now);
		expect(retry).toEqual({ ok: true, duplicate: false, profileEmail: 'satu@contoh.id' });
		expect(await db.select().from(schema.checkins)).toHaveLength(1);
		expect(await db.select().from(schema.quotaSnapshots)).toHaveLength(1);
	});

	test('H1 kegagalan evaluateAlerts tidak menggagalkan checkin yang sudah commit', async () => {
		const { db, sqlite } = makeDb();
		await seedProfile(db);
		const { request, now } = await checkinRequest(db, 'satu@contoh.id', { usedPercent: 99 });
		sqlite.exec(
			"CREATE TRIGGER gagal_alert BEFORE INSERT ON alerts BEGIN SELECT RAISE(ABORT, 'injeksi gagal'); END"
		);
		const result = await handleCheckin(db, request, now);
		expect(result.ok).toBe(true);
		expect(await db.select().from(schema.checkins)).toHaveLength(1);
	});

	test('H2 checkin konkuren identik: satu baru, satu duplicate, satu baris', async () => {
		const { db } = makeDb();
		await seedProfile(db);
		const { request, now } = await checkinRequest(db, 'satu@contoh.id');
		const results = await Promise.all([
			handleCheckin(db, request, now),
			handleCheckin(db, request, now)
		]);
		expect(results.every((result) => result.ok)).toBe(true);
		expect(results.filter((result) => result.ok && !result.duplicate)).toHaveLength(1);
		expect(results.filter((result) => result.ok && result.duplicate)).toHaveLength(1);
		expect(await db.select().from(schema.checkins)).toHaveLength(1);
		expect(await db.select().from(schema.quotaSnapshots)).toHaveLength(1);
	});

	test('H2 replay konkuren nonce sama idempotency beda: satu ok, satu 409', async () => {
		const { db } = makeDb();
		await seedProfile(db);
		const first = await checkinRequest(db, 'satu@contoh.id', { idempotencyKey: 'idem-a' });
		// Token kedua untuk profil yang sama tidak dipakai: replay harus token sama.
		// Buat request kedua dari token yang sama dengan tanda tangan baru.
		const secret = first.token.split('_')[2] ?? '';
		const signature = await signCheckin(secret, {
			timestamp: first.request.timestamp,
			nonce: first.request.nonce,
			idempotencyKey: 'idem-b',
			rawBody: first.request.rawBody
		});
		const second = { ...first.request, idempotencyKey: 'idem-b', signature };
		const results = await Promise.all([
			handleCheckin(db, first.request, first.now),
			handleCheckin(db, second, first.now)
		]);
		expect(results.filter((result) => result.ok)).toHaveLength(1);
		const rejected = results.find((result) => !result.ok);
		expect(rejected && !rejected.ok ? rejected.status : null).toBe(409);
		expect(await db.select().from(schema.checkins)).toHaveLength(1);
	});
});

describe('S7 M8 batas checkin', () => {
	test('recordedAt masa depan dan terlalu lama ditolak 422', async () => {
		const { db } = makeDb();
		await seedProfile(db);
		const now = Date.now();
		const future = await checkinRequest(db, 'satu@contoh.id', {
			now,
			recordedAt: new Date(now + 60 * 60 * 1000).toISOString()
		});
		const futureResult = await handleCheckin(db, future.request, now);
		expect(futureResult.ok).toBe(false);
		if (!futureResult.ok) expect(futureResult.status).toBe(422);

		const old = await checkinRequest(db, 'satu@contoh.id', {
			now,
			nonce: 'nonce-lama',
			idempotencyKey: 'idem-lama',
			recordedAt: new Date(now - 8 * 24 * 60 * 60 * 1000).toISOString()
		});
		const oldResult = await handleCheckin(db, old.request, now);
		expect(oldResult.ok).toBe(false);
		if (!oldResult.ok) expect(oldResult.status).toBe(422);
		expect(await db.select().from(schema.checkins)).toHaveLength(0);
	});

	test('scope token bukan checkin:write ditolak 401; header >128 ditolak 400', async () => {
		const { db } = makeDb();
		await seedProfile(db);
		const scoped = await checkinRequest(db, 'satu@contoh.id');
		await db.update(schema.pairingTokens).set({ scope: 'read' });
		const scopedResult = await handleCheckin(db, scoped.request, scoped.now);
		expect(scopedResult.ok).toBe(false);
		if (!scopedResult.ok) expect(scopedResult.status).toBe(401);

		const longNonce = await checkinRequest(db, 'satu@contoh.id', { nonce: 'n'.repeat(129) });
		await db.update(schema.pairingTokens).set({ scope: 'checkin:write' });
		const longResult = await handleCheckin(db, longNonce.request, longNonce.now);
		expect(longResult.ok).toBe(false);
		if (!longResult.ok) expect(longResult.status).toBe(400);
	});
});

describe('S7 H3/M4 alerts', () => {
	test('H3 evaluateAlerts konkuren menghasilkan tepat satu alert aktif', async () => {
		const { db } = makeDb();
		const profileId = await seedProfile(db);
		await seedUser(db, 'admin-1');
		const now = Date.now();
		const snapshot = kritisSnapshot(profileId, now);
		await Promise.all([
			evaluateAlerts(db, [snapshot], now, { push: false, telegramChatId: null, emailTo: null }),
			evaluateAlerts(db, [snapshot], now, { push: false, telegramChatId: null, emailTo: null })
		]);
		const active = (await db.select().from(schema.alerts)).filter(
			(alert) => alert.state === 'active'
		);
		expect(active).toHaveLength(1);
		const deliveries = await db.select().from(schema.alertDeliveries);
		expect(deliveries.filter((row) => row.channel === 'in-app')).toHaveLength(1);
	});

	test('M4 evaluasi kedua pesan sama <1 jam tidak menulis lastSeen', async () => {
		const { db } = makeDb();
		const profileId = await seedProfile(db);
		const now = Date.now();
		await evaluateAlerts(db, [kritisSnapshot(profileId, now)], now, {
			push: false,
			telegramChatId: null,
			emailTo: null
		});
		await evaluateAlerts(db, [kritisSnapshot(profileId, now + 60_000)], now + 60_000, {
			push: false,
			telegramChatId: null,
			emailTo: null
		});
		const alert = (await db.select().from(schema.alerts))[0];
		expect(alert?.lastSeenAt.getTime()).toBe(now);
		// Lewat 1 jam: lastSeen diperbarui.
		await evaluateAlerts(db, [kritisSnapshot(profileId, now + 3_700_000)], now + 3_700_000, {
			push: false,
			telegramChatId: null,
			emailTo: null
		});
		const later = (await db.select().from(schema.alerts))[0];
		expect(later?.lastSeenAt.getTime()).toBe(now + 3_700_000);
	});
});

describe('S7 H4/M6 profiles', () => {
	test('H4 latest snapshot per profil benar di tengah banyak snapshot lama', async () => {
		const { db } = makeDb();
		const profileId = await seedProfile(db);
		const now = Date.now();
		const rows = Array.from({ length: 200 }, (_, i) => ({
			id: `snap-${i}`,
			profileId,
			usedPercent: i % 90,
			resetAt: null,
			source: 'webhook',
			recordedAt: new Date(now - (200 - i) * 60_000)
		}));
		await db.insert(schema.quotaSnapshots).values(rows);
		await db.insert(schema.quotaSnapshots).values({
			id: 'snap-terbaru',
			profileId,
			usedPercent: 42,
			resetAt: new Date(now + 86_400_000),
			source: 'webhook',
			recordedAt: new Date(now)
		});
		const profiles = await listProfiles(db, { id: 'x', role: 'admin' }, now);
		expect(profiles[0]?.usedPercent).toBe(42);
		expect(profiles[0]?.resetAt).toBe(now + 86_400_000);
	});

	test('M6 ensureMutualWatch idempoten dan countWatchLinks benar', async () => {
		const { db } = makeDb();
		await addProfilesByEmail(db, ['a@contoh.id', 'b@contoh.id', 'c@contoh.id']);
		expect(await countWatchLinks(db)).toBe(6);
		expect(await ensureMutualWatch(db)).toBe(0);
		expect(await countWatchLinks(db)).toBe(6);
	});
});

describe('S7 H6/M10 outbox', () => {
	async function seedAlertDelivery(
		db: Db,
		options: {
			channel: string;
			state?: string;
			createdAt: number;
			recipientUserId?: string;
			target?: string;
		}
	): Promise<string> {
		const profileId = await seedProfile(db);
		const alertId = crypto.randomUUID();
		await db.insert(schema.alerts).values({
			id: alertId,
			profileId,
			kind: 'kuota-kritis',
			state: options.state ?? 'active',
			message: 'Kuota kritis.',
			firstSeenAt: new Date(options.createdAt),
			lastSeenAt: new Date(options.createdAt),
			resolvedAt: options.state === 'resolved' ? new Date(options.createdAt) : null
		});
		const deliveryId = crypto.randomUUID();
		await db.insert(schema.alertDeliveries).values({
			id: deliveryId,
			alertId,
			channel: options.channel,
			recipientUserId: options.recipientUserId ?? null,
			target: options.target ?? null,
			dedupeKey: `${alertId}:${options.channel}`,
			state: 'pending',
			attempts: 0,
			nextAttemptAt: new Date(options.createdAt),
			createdAt: new Date(options.createdAt)
		});
		return deliveryId;
	}

	test('H6 fetch Telegram yang menggantung dibatalkan timeout lalu retry terjadwal', async () => {
		const { db } = makeDb();
		const now = Date.now();
		const deliveryId = await seedAlertDelivery(db, {
			channel: 'telegram',
			createdAt: now,
			target: '12345'
		});
		let sawSignal = false;
		const hanging = (_url: string | URL | Request, init?: RequestInit) =>
			new Promise<Response>((_resolve, reject) => {
				sawSignal = init?.signal instanceof AbortSignal;
				const fallback = setTimeout(() => reject(new Error('tanpa-signal')), 400);
				init?.signal?.addEventListener('abort', () => {
					clearTimeout(fallback);
					reject(new Error('dibatalkan-timeout'));
				});
			});
		const first = await processOutbox(db, {
			fetchFn: hanging,
			now,
			telegramBotToken: 'token-uji',
			fetchTimeoutMs: 30
		});
		expect(sawSignal).toBe(true);
		expect(first.retried).toBe(1);
		const row = (await db.select().from(schema.alertDeliveries))[0];
		expect(row?.id).toBe(deliveryId);
		expect(row?.attempts).toBe(1);
		expect(row?.lastError).toContain('dibatalkan-timeout');
		expect(row?.nextAttemptAt?.getTime()).toBeGreaterThan(now);

		const later = await processOutbox(db, {
			fetchFn: async () => new Response(null, { status: 200 }),
			now: now + 61_000,
			telegramBotToken: 'token-uji'
		});
		expect(later.sent).toBe(1);
	});

	test('M10 placeholder push tanpa subscription tidak menghitung attempt; TTL 24 jam', async () => {
		const { db } = makeDb();
		await seedUser(db, 'admin-1');
		const vapid = { ...(await generateVapidKeys()), subject: 'mailto:admin@contoh.id' };
		const now = Date.now();
		await seedAlertDelivery(db, { channel: 'push', createdAt: now, recipientUserId: 'admin-1' });
		const first = await processOutbox(db, { now, vapid });
		expect(first.failed).toBe(0);
		let row = (await db.select().from(schema.alertDeliveries))[0];
		expect(row?.attempts).toBe(0);
		expect(row?.state).toBe('pending');
		expect(row?.nextAttemptAt?.getTime()).toBeGreaterThan(now);

		// Placeholder yang sudah lewat TTL ditandai selesai tanpa attempt.
		await db
			.update(schema.alertDeliveries)
			.set({ createdAt: new Date(now - 25 * 60 * 60 * 1000), nextAttemptAt: new Date(now) });
		const expired = await processOutbox(db, { now, vapid });
		expect(expired.skipped).toBe(1);
		row = (await db.select().from(schema.alertDeliveries))[0];
		expect(row?.attempts).toBe(0);
		expect(row?.state).toBe('skipped');
	});

	test('M10 delivery alert resolved dilewati tanpa fetch', async () => {
		const { db } = makeDb();
		const now = Date.now();
		await seedAlertDelivery(db, {
			channel: 'telegram',
			state: 'resolved',
			createdAt: now,
			target: '12345'
		});
		let calls = 0;
		const result = await processOutbox(db, {
			fetchFn: async () => {
				calls++;
				return new Response(null, { status: 200 });
			},
			now,
			telegramBotToken: 'token-uji'
		});
		expect(calls).toBe(0);
		expect(result.skipped).toBe(1);
		const row = (await db.select().from(schema.alertDeliveries))[0];
		expect(row?.state).toBe('skipped');
		expect(row?.attempts).toBe(0);
	});
});

describe('S7 M1 SSRF push endpoint', () => {
	async function keys() {
		const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
			'deriveBits'
		]);
		const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
		return {
			p256dh: base64UrlEncode(publicRaw),
			auth: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16)))
		};
	}

	test('subscribe menolak IP metadata/localhost/host asing, menerima FCM', async () => {
		const { db } = makeDb();
		await seedUser(db, 'admin-1');
		const subscriptionKeys = await keys();
		for (const endpoint of [
			'https://169.254.169.254/latest/meta-data',
			'https://localhost:8443/sub',
			'http://fcm.googleapis.com/fcm/send/x',
			'https://push.contoh.id/sub/1',
			'https://fcm.googleapis.com.evil.id/fcm/send/x'
		]) {
			await expect(
				subscribePush(db, 'admin-1', { endpoint, keys: subscriptionKeys })
			).rejects.toThrow();
		}
		const ok = await subscribePush(db, 'admin-1', {
			endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
			keys: subscriptionKeys
		});
		expect(ok.created).toBe(true);
		const mozilla = await subscribePush(db, 'admin-1', {
			endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc',
			keys: subscriptionKeys
		});
		expect(mozilla.created).toBe(true);
		const wns = await subscribePush(db, 'admin-1', {
			endpoint: 'https://db5p.notify.windows.com/w/?token=abc',
			keys: subscriptionKeys
		});
		expect(wns.created).toBe(true);
	});

	test('sendWebPush menolak host asing tanpa fetch dan memakai redirect manual + timeout', async () => {
		const subscriptionKeys = await keys();
		const vapid = { ...(await generateVapidKeys()), subject: 'mailto:admin@contoh.id' };
		let calls = 0;
		const foreign = await sendWebPush(
			{ endpoint: 'https://169.254.169.254/x', ...subscriptionKeys },
			'halo',
			vapid,
			async () => {
				calls++;
				return new Response(null, { status: 201 });
			}
		);
		expect(foreign.ok).toBe(false);
		expect(calls).toBe(0);

		let seenRedirect: string | undefined;
		let sawSignal = false;
		const ok = await sendWebPush(
			{ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', ...subscriptionKeys },
			'halo',
			vapid,
			async (_url, init) => {
				seenRedirect = init?.redirect;
				sawSignal = init?.signal instanceof AbortSignal;
				return new Response(null, { status: 201 });
			}
		);
		expect(ok.ok).toBe(true);
		expect(seenRedirect).toBe('manual');
		expect(sawSignal).toBe(true);
	});
});
