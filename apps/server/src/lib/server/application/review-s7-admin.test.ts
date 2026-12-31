import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { createAuth } from '../auth';
import { withHeaders } from '../cookies';
import { createDb, type Db } from '../db';
import {
	CONTENT_SECURITY_POLICY,
	isPublicPath,
	securityRedirectResponse,
	shouldSkipSessionLookup
} from '../http-security';
import { migrate } from '../migrate';
import * as schema from '../schema';
import { isTwoFactorEnabled, totpEnableFailure } from './account-security';
import { addAccountsAdmin, adminOverview, listInvites } from './admin';
import { claimInviteUse, claimSetupAdmin, isSetupAdminClaim } from './auth-claims';
import { createInvite } from './invites-tokens';
import { parseEmailList } from './shared';

process.env.BETTER_AUTH_SECRET = 'test-secret-minimal-32-karakter-123456';
process.env.SETUP_TOKEN = 'test-setup-token-1234';
process.env.PAIRING_MASTER_SECRET = 'test-pairing-master-secret-32-karakter';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';

const admin = { id: 'admin-1', email: 'admin-1@contoh.id', role: 'admin' };

function makeDb() {
	const created = createDb(':memory:');
	migrate(created.sqlite);
	return created;
}

async function seedAdmin(db: Db): Promise<void> {
	const now = new Date();
	await db.insert(schema.user).values({
		id: admin.id,
		name: 'Admin',
		email: admin.email,
		role: 'admin',
		createdAt: now,
		updatedAt: now
	});
}

describe('S7 M8/M5 admin', () => {
	test('addAccountsAdmin menolak lebih dari 100 email sekaligus', async () => {
		const { db } = makeDb();
		await seedAdmin(db);
		const many = Array.from({ length: 101 }, (_, i) => `pengguna${i}@contoh.id`).join('\n');
		await expect(addAccountsAdmin(db, admin, many)).rejects.toThrow('100');
		expect(await db.select().from(schema.monitoredProfiles)).toHaveLength(0);
	});

	test('listInvites dibatasi 200 dan adminOverview menghitung via agregat', async () => {
		const { db } = makeDb();
		await seedAdmin(db);
		const now = Date.now();
		await db.insert(schema.invites).values(
			Array.from({ length: 205 }, (_, i) => ({
				id: `invite-${i}`,
				email: `pengguna${i}@contoh.id`,
				tokenHash: `hash-${i}`,
				role: 'member',
				createdBy: admin.id,
				expiresAt: new Date(now + 86_400_000),
				createdAt: new Date(now + i)
			}))
		);
		expect(await listInvites(db, admin)).toHaveLength(200);

		const profileId = 'profil-1';
		await db.insert(schema.monitoredProfiles).values({
			id: profileId,
			email: 'profil@contoh.id',
			label: 'profil',
			status: 'siap',
			createdAt: new Date(now),
			updatedAt: new Date(now)
		});
		await db.insert(schema.alerts).values({
			id: 'alert-1',
			profileId,
			kind: 'kuota-kritis',
			state: 'active',
			message: 'kritis',
			firstSeenAt: new Date(now),
			lastSeenAt: new Date(now)
		});
		await db.insert(schema.alertDeliveries).values(
			Array.from({ length: 15 }, (_, i) => ({
				id: `delivery-${i}`,
				alertId: 'alert-1',
				channel: i % 2 === 0 ? 'push' : 'telegram',
				dedupeKey: `dedupe-${i}`,
				state: i < 10 ? 'sent' : 'pending',
				attempts: 1,
				createdAt: new Date(now + i)
			}))
		);
		// Ringkasan harus agregat SQL, bukan hitungan daftar terpotong 200.
		await db.insert(schema.monitoredProfiles).values(
			Array.from({ length: 204 }, (_, i) => ({
				id: `profil-banyak-${i}`,
				email: `profil${i}@contoh.id`,
				label: `profil${i}`,
				status: 'siap',
				createdAt: new Date(now),
				updatedAt: new Date(now)
			}))
		);
		await db.insert(schema.user).values(
			Array.from({ length: 204 }, (_, i) => ({
				id: `pengguna-${i}`,
				name: `Pengguna ${i}`,
				email: `pengguna-banyak${i}@contoh.id`,
				role: 'member',
				createdAt: new Date(now),
				updatedAt: new Date(now)
			}))
		);
		await db.insert(schema.pairingTokens).values(
			Array.from({ length: 205 }, (_, i) => ({
				id: `token-${i}`,
				profileId,
				tokenHash: `hash-token-${i}`,
				createdAt: new Date(now + i),
				revokedAt: i === 0 ? new Date(now) : null
			}))
		);
		const overview = await adminOverview(db, admin);
		expect(overview.summary).toEqual({
			profiles: 205,
			users: 205,
			activeInvites: 205,
			activeTokens: 204
		});
		expect(overview.outbox.total).toBe(15);
		expect(overview.outbox.byState).toEqual({ sent: 10, pending: 5 });
		expect(overview.outbox.byChannel).toEqual({ push: 8, telegram: 7 });
		expect(overview.outbox.recent).toHaveLength(10);
		expect(overview.outbox.recent[0]?.id).toBe('delivery-14');
	});
});

describe('S7 M9 klaim atomik setup dan undangan', () => {
	test('claimSetupAdmin konkuren: hanya satu pemenang, retry email sama boleh', async () => {
		const { db } = makeDb();
		const now = Date.now();
		const results = await Promise.all([
			claimSetupAdmin(db, 'pertama@contoh.id', now),
			claimSetupAdmin(db, 'kedua@contoh.id', now)
		]);
		expect(results.filter(Boolean)).toHaveLength(1);
		const winner = results[0] ? 'pertama@contoh.id' : 'kedua@contoh.id';
		const loser = results[0] ? 'kedua@contoh.id' : 'pertama@contoh.id';
		expect(await claimSetupAdmin(db, winner, now + 1000)).toBe(true);
		expect(await claimSetupAdmin(db, loser, now + 1000)).toBe(false);
	});

	test('claimInviteUse konkuren: hanya satu pemenang', async () => {
		const { db } = makeDb();
		const now = Date.now();
		await db.insert(schema.invites).values({
			id: 'invite-1',
			email: 'anggota@contoh.id',
			tokenHash: 'hash-undangan',
			role: 'member',
			expiresAt: new Date(now + 86_400_000),
			createdAt: new Date(now)
		});
		const results = await Promise.all([
			claimInviteUse(db, 'invite-1', now),
			claimInviteUse(db, 'invite-1', now)
		]);
		expect(results.filter(Boolean)).toHaveLength(1);
		const row = (await db.select().from(schema.invites))[0];
		expect(row?.usedAt).not.toBeNull();
	});
});

describe('S7 M11 dedupe CLI/admin', () => {
	test('parseEmailList satu parser untuk semua jalur', () => {
		expect(parseEmailList('a@contoh.id, b@contoh.id\nc@contoh.id; d@contoh.id')).toEqual([
			'a@contoh.id',
			'b@contoh.id',
			'c@contoh.id',
			'd@contoh.id'
		]);
		expect(parseEmailList('  \n ')).toEqual([]);
	});

	test('createInvite CLI memvalidasi email/role dan menulis audit actor null', async () => {
		const { db } = makeDb();
		await expect(createInvite(db, 'bukan-email', 'member', null)).rejects.toThrow();
		await expect(createInvite(db, 'baru@contoh.id', 'superuser', null)).rejects.toThrow();
		const token = await createInvite(db, 'Baru@Contoh.id', 'viewer', null);
		expect(token.length).toBeGreaterThan(10);
		const invite = (await db.select().from(schema.invites))[0];
		expect(invite?.email).toBe('baru@contoh.id');
		expect(invite?.role).toBe('viewer');
		expect(invite?.createdBy).toBeNull();
		const auditRows = await db
			.select()
			.from(schema.auditLog)
			.where(eq(schema.auditLog.action, 'invite-created'));
		expect(auditRows).toHaveLength(1);
		expect(auditRows[0]?.actorUserId).toBeNull();
		expect(auditRows[0]?.target).toBe('baru@contoh.id');
	});
});

describe('S7 M2/M3 header keamanan dan jalur publik', () => {
	test('CSP nyata dan lookup sesi dilewati untuk healthz/readyz/checkin/robots', () => {
		expect(CONTENT_SECURITY_POLICY).toContain("default-src 'self'");
		expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
		expect(CONTENT_SECURITY_POLICY).toContain("img-src 'self' data:");
		expect(CONTENT_SECURITY_POLICY).toContain("base-uri 'self'");
		expect(CONTENT_SECURITY_POLICY).toContain("form-action 'self'");
		for (const path of ['/healthz', '/readyz', '/api/checkin', '/robots.txt']) {
			expect(shouldSkipSessionLookup(path)).toBe(true);
			expect(isPublicPath(path)).toBe(true);
		}
		expect(shouldSkipSessionLookup('/')).toBe(false);
		expect(shouldSkipSessionLookup('/admin')).toBe(false);
		expect(isPublicPath('/login')).toBe(true);
		expect(isPublicPath('/admin')).toBe(false);
	});
});

describe('S7 H5 header diteruskan ke Better Auth', () => {
	test('withHeaders mempertahankan IP/UA dan menimpa cookie', () => {
		const base = new Headers({
			'x-forwarded-for': '203.0.113.7',
			'user-agent': 'Peramban Uji',
			cookie: 'lama=1'
		});
		const merged = withHeaders(base, { cookie: 'baru=2', 'x-setup-token': 'rahasia-uji' });
		expect(merged.get('x-forwarded-for')).toBe('203.0.113.7');
		expect(merged.get('user-agent')).toBe('Peramban Uji');
		expect(merged.get('cookie')).toBe('baru=2');
		expect(merged.get('x-setup-token')).toBe('rahasia-uji');
	});

	test('sesi menyimpan IP dan user-agent dari header', async () => {
		const { db } = makeDb();
		const auth = createAuth(db);
		const response = await auth.api.signUpEmail({
			body: { name: 'Admin', email: 'admin@contoh.id', password: 'kata-sandi-kuat-123' },
			headers: new Headers({
				'x-setup-token': 'test-setup-token-1234',
				'x-forwarded-for': '203.0.113.7',
				'user-agent': 'Peramban Uji'
			}),
			asResponse: true
		});
		expect(response.ok).toBe(true);
		const sessions = await db.select().from(schema.session);
		expect(sessions[0]?.ipAddress).toBe('203.0.113.7');
		expect(sessions[0]?.userAgent).toBe('Peramban Uji');
		const users = await db.select().from(schema.user);
		expect(users[0]?.role).toBe('admin');
	});
});

describe('S7 M7 migrasi 0002 index', () => {
	test('DB lama berisi data: 0002 diterapkan sekali, index ada, data utuh', async () => {
		const created = createDb(':memory:');
		const { sqlite } = created;
		const dir = join(import.meta.dir, '../../../../drizzle');
		sqlite.exec(
			'CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at integer NOT NULL)'
		);
		for (const file of ['0000_init.sql', '0001_fase4_admin_push.sql']) {
			sqlite.exec(readFileSync(join(dir, file), 'utf8'));
			sqlite
				.query('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)')
				.run(file, Date.now());
		}
		sqlite
			.query(
				"INSERT INTO monitored_profiles (id, email, label, status, created_at, updated_at) VALUES ('p1', 'lama@contoh.id', 'lama', 'siap', 1, 1)"
			)
			.run();

		const applied = migrate(sqlite);
		expect(applied).toEqual([
			'0002_index_review.sql',
			'0003_bridge_persona_mailbox.sql',
			'0004_additional_tokens.sql'
		]);
		expect(migrate(sqlite)).toEqual([]);
		const profile = sqlite.query('SELECT email FROM monitored_profiles WHERE id = ?').get('p1') as {
			email: string;
		};
		expect(profile.email).toBe('lama@contoh.id');
		const indexes = (
			sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index'").all() as {
				name: string;
			}[]
		).map((row) => row.name);
		for (const name of [
			'profile_access_profile_id_idx',
			'pairing_tokens_profile_id_idx',
			'invites_email_idx',
			'invites_created_at_idx',
			'audit_log_created_at_idx',
			'passkey_user_id_idx',
			'push_subscriptions_user_id_idx',
			'session_user_id_idx',
			'account_user_id_idx',
			'two_factor_user_id_idx',
			'verification_identifier_idx',
			'alert_deliveries_alert_id_idx'
		]) {
			expect(indexes).toContain(name);
		}
	});
});

describe('re-review M-2/L-2/L-3', () => {
	test('isSetupAdminClaim: klaim lama + total>1 tidak memberi admin', () => {
		expect(isSetupAdminClaim(1, 'admin@contoh.id', 'admin@contoh.id')).toBe(true);
		expect(isSetupAdminClaim(1, null, 'admin@contoh.id')).toBe(true);
		expect(isSetupAdminClaim(1, 'lain@contoh.id', 'admin@contoh.id')).toBe(false);
		expect(isSetupAdminClaim(2, 'admin@contoh.id', 'admin@contoh.id')).toBe(false);
		expect(isSetupAdminClaim(5, null, 'admin@contoh.id')).toBe(false);
	});

	test('klaim setup lama tidak mengangkat undangan member jadi admin', async () => {
		const { db } = makeDb();
		await seedAdmin(db);
		// Klaim lama admin pertama yang sudah dihapus; email sama diundang member.
		expect(await claimSetupAdmin(db, 'lama@contoh.id')).toBe(true);
		const token = await createInvite(db, 'lama@contoh.id', 'member', admin.id);
		const auth = createAuth(db);
		const response = await auth.api.signUpEmail({
			body: { name: 'Lama', email: 'lama@contoh.id', password: 'kata-sandi-kuat-123' },
			headers: new Headers({ 'x-invite-token': token }),
			asResponse: true
		});
		expect(response.ok).toBe(true);
		const rows = await db.select().from(schema.user).where(eq(schema.user.email, 'lama@contoh.id'));
		expect(rows[0]?.role).toBe('member');
		// Klaim basi dibersihkan agar tidak hidup lagi di kemudian hari.
		expect(await db.select().from(schema.settings)).toHaveLength(0);
	});

	test('admin pertama membersihkan klaim setup setelah diberi peran', async () => {
		const { db } = makeDb();
		const auth = createAuth(db);
		const response = await auth.api.signUpEmail({
			body: { name: 'Admin', email: 'admin@contoh.id', password: 'kata-sandi-kuat-123' },
			headers: new Headers({ 'x-setup-token': 'test-setup-token-1234' }),
			asResponse: true
		});
		expect(response.ok).toBe(true);
		const rows = await db.select().from(schema.user);
		expect(rows[0]?.role).toBe('admin');
		expect(await db.select().from(schema.settings)).toHaveLength(0);
	});

	test('guard TOTP aktif dan pesan kegagalan sesuai penyebab', async () => {
		const { db } = makeDb();
		await seedAdmin(db);
		expect(await isTwoFactorEnabled(db, admin.id)).toBe(false);
		await db
			.update(schema.user)
			.set({ twoFactorEnabled: true })
			.where(eq(schema.user.id, admin.id));
		expect(await isTwoFactorEnabled(db, admin.id)).toBe(true);
		expect(totpEnableFailure('INVALID_PASSWORD')).toEqual({
			status: 401,
			error: 'Kata sandi salah.'
		});
		expect(totpEnableFailure('TOTP_ALREADY_ENABLED').status).toBe(409);
		expect(totpEnableFailure('TOTP_ALREADY_ENABLED').error).toContain('sudah aktif');
		expect(totpEnableFailure('LAINNYA').error).not.toContain('Kata sandi salah');
		expect(totpEnableFailure(null).error).not.toContain('Kata sandi salah');
	});

	test('redirect 303 membawa header keamanan', () => {
		const response = securityRedirectResponse('/login');
		expect(response.status).toBe(303);
		expect(response.headers.get('location')).toBe('/login');
		expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
		expect(response.headers.get('x-frame-options')).toBe('DENY');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
	});
});
