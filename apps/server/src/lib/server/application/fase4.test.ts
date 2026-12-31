import { beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createAuth } from '../auth';
import { cookieHeaderFromSetCookie } from '../cookies';
import { createDb, type Db } from '../db';
import { migrate } from '../migrate';
import { base64UrlEncode, generateVapidKeys } from '../push/web-push';
import * as schema from '../schema';
import {
	type Actor,
	AdminError,
	addAccountsAdmin,
	createInviteAdmin,
	createPairingTokenAdmin,
	grantProfileAccess,
	listInvites,
	listPairingTokens,
	requireAdmin,
	revokeInvite,
	revokePairingToken,
	revokeProfileAccess,
	rotatePairingToken
} from './admin';
import { evaluateAlerts } from './alerts';
import { processOutbox } from './outbox';
import { listProfiles } from './profiles';
import { subscribePush, unsubscribePush } from './push-subscriptions';

process.env.BETTER_AUTH_SECRET = 'test-secret-better-auth-32-karakter!!';
process.env.SETUP_TOKEN = 'test-setup-token-1234';
process.env.PAIRING_MASTER_SECRET = 'test-pairing-master-secret-32-karakter';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';

let db: Db;
let auth: ReturnType<typeof createAuth>;
let admin: Actor;
let member: Actor;
let adminCookie = '';
let profileId = '';
let vapid: { publicKey: string; privateKey: string; subject: string };

async function signUp(email: string, headers: Headers) {
	return auth.api.signUpEmail({
		body: { name: email.split('@')[0] ?? email, email, password: 'kata-sandi-kuat-123' },
		headers,
		asResponse: true
	});
}

async function actorByEmail(email: string): Promise<Actor> {
	const rows = await db.select().from(schema.user).where(eq(schema.user.email, email)).limit(1);
	const row = rows[0];
	if (!row) throw new Error(`user ${email} tidak ada`);
	return { id: row.id, email: row.email, role: row.role };
}

async function makeSubscription(userId: string, endpoint: string) {
	const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
		'deriveBits'
	]);
	const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
	return subscribePush(db, userId, {
		endpoint,
		keys: {
			p256dh: base64UrlEncode(publicRaw),
			auth: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16)))
		}
	});
}

function base32Decode(value: string): Uint8Array {
	const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
	let bits = 0;
	let accumulator = 0;
	const bytes: number[] = [];
	for (const char of value.replaceAll('=', '').toUpperCase()) {
		const index = alphabet.indexOf(char);
		if (index < 0) continue;
		accumulator = (accumulator << 5) | index;
		bits += 5;
		if (bits >= 8) {
			bytes.push((accumulator >>> (bits - 8)) & 0xff);
			bits -= 8;
		}
	}
	return new Uint8Array(bytes);
}

async function totpCode(secretBase32: string, now = Date.now()): Promise<string> {
	const counter = Math.floor(now / 30000);
	const message = new Uint8Array(8);
	new DataView(message.buffer).setBigUint64(0, BigInt(counter), false);
	const key = await crypto.subtle.importKey(
		'raw',
		base32Decode(secretBase32) as BufferSource,
		{ name: 'HMAC', hash: 'SHA-1' },
		false,
		['sign']
	);
	const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, message as BufferSource));
	const offset = (digest[19] ?? 0) & 0x0f;
	const binary =
		(((digest[offset] ?? 0) & 0x7f) << 24) |
		(((digest[offset + 1] ?? 0) & 0xff) << 16) |
		(((digest[offset + 2] ?? 0) & 0xff) << 8) |
		(digest[offset + 3] ?? 0);
	return String(binary % 1_000_000).padStart(6, '0');
}

beforeAll(async () => {
	const created = createDb(':memory:');
	db = created.db;
	migrate(created.sqlite);
	auth = createAuth(db);
	const adminResponse = await signUp(
		'admin@contoh.id',
		new Headers({ 'x-setup-token': 'test-setup-token-1234' })
	);
	expect(adminResponse.ok).toBe(true);
	adminCookie = cookieHeaderFromSetCookie(adminResponse.headers);
	admin = await actorByEmail('admin@contoh.id');
	const invite = await createInviteAdmin(db, admin, 'anggota@contoh.id', 'member');
	const memberResponse = await signUp(
		'anggota@contoh.id',
		new Headers({ 'x-invite-token': invite.token })
	);
	expect(memberResponse.ok).toBe(true);
	member = await actorByEmail('anggota@contoh.id');
	const added = await addAccountsAdmin(
		db,
		admin,
		'satu@contoh.id\ndua@contoh.id, satu@contoh.id\nbukan-email'
	);
	expect(added.added).toHaveLength(2);
	expect(added.existing).toHaveLength(1);
	expect(added.invalid).toEqual(['bukan-email']);
	const profiles = await db.select().from(schema.monitoredProfiles);
	profileId = profiles.find((profile) => profile.email === 'satu@contoh.id')?.id ?? '';
	vapid = { ...(await generateVapidKeys()), subject: 'mailto:admin@contoh.id' };
});

describe('otorisasi admin di server', () => {
	test('non-admin ditolak semua use-case admin', async () => {
		expect(() => requireAdmin(member)).toThrow(AdminError);
		await expect(listInvites(db, member)).rejects.toThrow('Hanya admin');
		await expect(createInviteAdmin(db, member, 'x@contoh.id', 'member')).rejects.toThrow(
			'Hanya admin'
		);
		await expect(createPairingTokenAdmin(db, member, profileId)).rejects.toThrow('Hanya admin');
		await expect(grantProfileAccess(db, member, member.id, profileId, 'viewer')).rejects.toThrow(
			'Hanya admin'
		);
		await expect(addAccountsAdmin(db, member, 'tiga@contoh.id')).rejects.toThrow('Hanya admin');
	});
});

describe('undangan', () => {
	test('cabut dan kedaluwarsa membuat undangan tidak bisa dipakai', async () => {
		const invite = await createInviteAdmin(db, admin, 'dicabut@contoh.id', 'viewer');
		const listed = await listInvites(db, admin);
		const row = listed.find((item) => item.email === 'dicabut@contoh.id');
		expect(row?.status).toBe('aktif');
		expect(await revokeInvite(db, admin, row?.id ?? '')).toBe(true);
		const after = await listInvites(db, admin);
		expect(after.find((item) => item.email === 'dicabut@contoh.id')?.status).toBe('dicabut');
		const rejected = await signUp(
			'dicabut@contoh.id',
			new Headers({ 'x-invite-token': invite.token })
		);
		expect(rejected.ok).toBe(false);

		const expired = await createInviteAdmin(db, admin, 'basi@contoh.id', 'member');
		await db
			.update(schema.invites)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.where(eq(schema.invites.email, 'basi@contoh.id'));
		const listedExpired = await listInvites(db, admin);
		expect(listedExpired.find((item) => item.email === 'basi@contoh.id')?.status).toBe(
			'kedaluwarsa'
		);
		const rejectedExpired = await signUp(
			'basi@contoh.id',
			new Headers({ 'x-invite-token': expired.token })
		);
		expect(rejectedExpired.ok).toBe(false);
	});
});

describe('token pairing dan akses profil', () => {
	test('secret tampil sekali, tidak ada di daftar, cabut dan rotasi bekerja', async () => {
		const created = await createPairingTokenAdmin(db, admin, profileId);
		expect(created.token.startsWith('pk_')).toBe(true);
		const listed = await listPairingTokens(db, admin);
		expect(JSON.stringify(listed)).not.toContain(created.token);
		const active = listed.find((token) => token.profileId === profileId && token.active);
		expect(active).toBeDefined();
		expect(await revokePairingToken(db, admin, active?.id ?? '')).toBe(true);

		const rotated = await rotatePairingToken(db, admin, profileId);
		expect(rotated.token).not.toBe(created.token);
		const after = await listPairingTokens(db, admin);
		expect(after.filter((token) => token.profileId === profileId && token.active)).toHaveLength(1);
	});

	test('akses per profil menentukan profil yang terlihat member', async () => {
		expect(await listProfiles(db, member)).toHaveLength(0);
		await grantProfileAccess(db, admin, member.id, profileId, 'viewer');
		const visible = await listProfiles(db, member);
		expect(visible.map((profile) => profile.email)).toEqual(['satu@contoh.id']);
		expect(await revokeProfileAccess(db, admin, member.id, profileId)).toBe(true);
		expect(await listProfiles(db, member)).toHaveLength(0);
	});
});

describe('push subscription dan outbox', () => {
	test('subscribe/unsubscribe hanya milik sendiri', async () => {
		const endpoint = 'https://fcm.googleapis.com/fcm/send/milik-admin';
		await makeSubscription(admin.id, endpoint);
		expect(await unsubscribePush(db, member.id, endpoint)).toBe(false);
		expect(await unsubscribePush(db, admin.id, endpoint)).toBe(true);
	});

	test('outbox terkirim sekali, 410 membersihkan subscription, retry tidak dobel', async () => {
		await makeSubscription(admin.id, 'https://fcm.googleapis.com/fcm/send/utama');
		const now = Date.now();
		await evaluateAlerts(
			db,
			[
				{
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
				}
			],
			now,
			{ push: true, telegramChatId: '12345', emailTo: 'admin@contoh.id' }
		);
		const calls: string[] = [];
		const fetchOk = async (url: string | URL | Request) => {
			calls.push(String(url));
			return new Response(null, { status: 201 });
		};
		const first = await processOutbox(db, {
			fetchFn: fetchOk,
			now,
			vapid,
			telegramBotToken: 'token-uji',
			emailWebhook: { url: 'https://email.contoh.id/hook' }
		});
		expect(first.sent).toBe(3);
		expect(calls).toHaveLength(3);
		const second = await processOutbox(db, {
			fetchFn: fetchOk,
			now,
			vapid,
			telegramBotToken: 'token-uji',
			emailWebhook: { url: 'https://email.contoh.id/hook' }
		});
		expect(second.claimed).toBe(0);
		expect(calls).toHaveLength(3);

		// Alert baru di profil kedua: push 410 harus menghapus subscription.
		const profiles = await db.select().from(schema.monitoredProfiles);
		const secondProfile = profiles.find((profile) => profile.email === 'dua@contoh.id');
		await evaluateAlerts(
			db,
			[
				{
					profileId: secondProfile?.id ?? '',
					email: 'dua@contoh.id',
					label: 'dua',
					plan: null,
					claimed: true,
					usedPercent: 100,
					resetAt: null,
					lastSeenAt: now,
					status: 'siap',
					currentTask: null
				}
			],
			now,
			{ push: true, telegramChatId: null, emailTo: null }
		);
		const gone = await processOutbox(db, {
			fetchFn: async () => new Response(null, { status: 410 }),
			now,
			vapid
		});
		expect(gone.removedSubscriptions).toBe(1);
		const remaining = await db.select().from(schema.pushSubscriptions);
		expect(remaining).toHaveLength(0);
	});

	test('kegagalan sementara di-retry dengan backoff lalu terkirim sekali', async () => {
		await makeSubscription(admin.id, 'https://fcm.googleapis.com/fcm/send/retry');
		const now = Date.now();
		// Alert profil pertama masih aktif; buat delivery manual untuk alert itu.
		const alerts = await db.select().from(schema.alerts);
		const alert = alerts.find((row) => row.profileId === profileId);
		const subscription = (await db.select().from(schema.pushSubscriptions))[0];
		await db.insert(schema.alertDeliveries).values({
			id: crypto.randomUUID(),
			alertId: alert?.id ?? '',
			channel: 'push',
			recipientUserId: admin.id,
			subscriptionId: subscription?.id,
			target: subscription?.endpoint,
			dedupeKey: `${alert?.id}:push:retry-uji`,
			state: 'pending',
			attempts: 0,
			nextAttemptAt: new Date(now),
			createdAt: new Date(now)
		});
		let attempts = 0;
		const flaky = async () => {
			attempts++;
			return new Response(null, { status: attempts === 1 ? 500 : 201 });
		};
		const first = await processOutbox(db, {
			fetchFn: flaky,
			now,
			vapid
		});
		expect(first.retried).toBe(1);
		// Belum jatuh tempo: tidak dikirim lagi.
		const early = await processOutbox(db, {
			fetchFn: flaky,
			now: now + 1000,
			vapid
		});
		expect(early.claimed).toBe(0);
		const later = await processOutbox(db, {
			fetchFn: flaky,
			now: now + 61_000,
			vapid
		});
		expect(later.sent).toBe(1);
		expect(attempts).toBe(2);
	});
});

describe('TOTP dan passkey (batas tanpa browser)', () => {
	test('TOTP: enable butuh password, verifikasi kode mengaktifkan, disable butuh password', async () => {
		const headers = new Headers({ cookie: adminCookie });
		const wrong = await auth.api.enableTwoFactor({
			body: { password: 'salah-total-123456' },
			headers,
			asResponse: true
		});
		expect(wrong.ok).toBe(false);

		const enabled = await auth.api.enableTwoFactor({
			body: { password: 'kata-sandi-kuat-123' },
			headers,
			asResponse: true
		});
		expect(enabled.ok).toBe(true);
		const body = (await enabled.json()) as { totpURI: string; backupCodes: string[] };
		expect(body.backupCodes.length).toBeGreaterThan(0);
		const secret = new URL(body.totpURI).searchParams.get('secret') ?? '';
		expect(secret.length).toBeGreaterThan(0);

		const verified = await auth.api.verifyTOTP({
			body: { code: await totpCode(secret) },
			headers,
			asResponse: true
		});
		expect(verified.ok).toBe(true);
		const row = (await db.select().from(schema.user).where(eq(schema.user.id, admin.id)))[0];
		expect(row?.twoFactorEnabled).toBe(true);

		// Sesi segar: login ulang (dengan TOTP) sebelum aksi sensitif.
		const signIn = await auth.api.signInEmail({
			body: { email: 'admin@contoh.id', password: 'kata-sandi-kuat-123' },
			asResponse: true
		});
		const freshCookie = cookieHeaderFromSetCookie(signIn.headers);
		const verifyLogin = await auth.api.verifyTOTP({
			body: { code: await totpCode(secret) },
			headers: new Headers({ cookie: freshCookie }),
			asResponse: true
		});
		expect(verifyLogin.ok).toBe(true);
		adminCookie = cookieHeaderFromSetCookie(verifyLogin.headers) || freshCookie;
		const disabled = await auth.api.disableTwoFactor({
			body: { password: 'kata-sandi-kuat-123' },
			headers: new Headers({ cookie: adminCookie }),
			asResponse: true
		});
		expect(disabled.ok).toBe(true);
	});

	test('passkey: opsi registrasi hanya untuk sesi login; ceremony butuh browser', async () => {
		const anonymous = await auth.api.generatePasskeyRegistrationOptions({
			asResponse: true
		});
		expect(anonymous.ok).toBe(false);
		const signIn = await auth.api.signInEmail({
			body: { email: 'admin@contoh.id', password: 'kata-sandi-kuat-123' },
			asResponse: true
		});
		expect(signIn.ok).toBe(true);
		adminCookie = cookieHeaderFromSetCookie(signIn.headers);
		const options = await auth.api.generatePasskeyRegistrationOptions({
			headers: new Headers({ cookie: adminCookie }),
			asResponse: true
		});
		expect(options.ok).toBe(true);
		const body = (await options.json()) as { challenge?: string; rp?: { id?: string } };
		expect(body.challenge).toBeTruthy();
		expect(body.rp?.id).toBe('localhost');
		const listed = await auth.api.listPasskeys({
			headers: new Headers({ cookie: adminCookie }),
			asResponse: true
		});
		expect(listed.ok).toBe(true);
		expect(await listed.json()).toEqual([]);
	});
});
