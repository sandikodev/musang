import { beforeAll, describe, expect, test } from 'bun:test';
import { signCheckin } from '@musang/core/pairing';
import { createAuth } from '../auth';
import { cookieHeaderFromSetCookie } from '../cookies';
import { createDb, type Db } from '../db';
import { migrate } from '../migrate';
import { listActiveAlerts } from './alerts';
import { handleCheckin } from './checkin';
import { importSpaceExport, type SpaceExport } from './import-space';
import { createInvite, createPairingToken } from './invites-tokens';
import { countWatchLinks, listProfiles } from './profiles';

process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.SETUP_TOKEN = 'test-setup-token-1234';
process.env.PAIRING_MASTER_SECRET = 'test-pairing-secret-test-pairing-secret';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';

const fixture: SpaceExport = {
	schemaVersion: 1,
	exportedAt: '2026-12-31T00:56:00.000Z',
	source: 'test',
	profiles: [
		{
			legacyId: 1,
			email: 'inti@contoh.id',
			label: 'Inti',
			plan: 'Free',
			status: 'siap',
			claimed: false
		},
		{
			legacyId: 2,
			email: 'dua@contoh.id',
			label: 'dua',
			plan: null,
			status: 'siap',
			claimed: false
		},
		{
			legacyId: 3,
			email: 'tiga@contoh.id',
			label: 'tiga',
			plan: null,
			status: 'siap',
			claimed: false
		}
	],
	quotaSnapshots: [
		{
			profileLegacyId: 1,
			usedPercent: 1,
			plan: 'Free',
			resetAt: '2027-01-07T00:29:00.000Z',
			recordedAt: null,
			source: 'import'
		}
	],
	watchRule: { kind: 'mutual-all', thresholdPercent: 80, staleHours: 24 },
	watchLinks: [],
	counts: { profiles: 3, quotaSnapshots: 1, watchLinks: 6 }
};

let db: Db;

beforeAll(() => {
	const created = createDb(':memory:');
	db = created.db;
	migrate(created.sqlite);
});

describe('importer ekspor Space', () => {
	test('dry-run tidak menulis, impor nyata idempoten', async () => {
		const dry = await importSpaceExport(db, fixture, { dryRun: true });
		expect(dry.profilesAdded).toBe(3);
		expect(await listProfiles(db, { id: 'x', role: 'admin' })).toHaveLength(0);

		const first = await importSpaceExport(db, fixture);
		expect(first.profilesAdded).toBe(3);
		expect(first.snapshotsAdded).toBe(1);
		expect(first.watchLinksTotal).toBe(6);
		expect(await countWatchLinks(db)).toBe(6);

		const second = await importSpaceExport(db, fixture);
		expect(second.profilesAdded).toBe(0);
		expect(second.profilesExisting).toBe(3);
		expect(second.snapshotsAdded).toBe(0);
		expect(second.watchLinksTotal).toBe(6);

		const profiles = await listProfiles(
			db,
			{ id: 'x', role: 'admin' },
			Date.parse('2026-12-31T01:00:00Z')
		);
		expect(profiles[0]?.email).toBe('inti@contoh.id');
		expect(profiles[0]?.usedPercent).toBe(1);
	});
});

describe('check-in berpasangan', () => {
	test('HMAC valid diterima, duplikat idempoten, replay dan tanda tangan salah ditolak', async () => {
		const token = await createPairingToken(db, 'dua@contoh.id');
		const secret = token.split('_')[2] ?? '';
		const now = Date.now();
		const rawBody = JSON.stringify({ version: 1, usedPercent: 97, status: 'sibuk' });
		const base = {
			authorization: `Bearer ${token}`,
			timestamp: String(now),
			nonce: 'nonce-1',
			idempotencyKey: 'idem-1',
			rawBody
		};
		const signature = await signCheckin(secret, {
			timestamp: base.timestamp,
			nonce: base.nonce,
			idempotencyKey: base.idempotencyKey,
			rawBody
		});

		const ok = await handleCheckin(db, { ...base, signature }, now);
		expect(ok).toEqual({ ok: true, duplicate: false, profileEmail: 'dua@contoh.id' });

		const duplicate = await handleCheckin(db, { ...base, signature }, now);
		expect(duplicate.ok && duplicate.duplicate).toBe(true);

		const replaySignature = await signCheckin(secret, {
			timestamp: base.timestamp,
			nonce: 'nonce-1',
			idempotencyKey: 'idem-2',
			rawBody
		});
		const replay = await handleCheckin(
			db,
			{ ...base, idempotencyKey: 'idem-2', signature: replaySignature },
			now
		);
		expect(replay.ok).toBe(false);

		const bad = await handleCheckin(
			db,
			{ ...base, nonce: 'nonce-9', idempotencyKey: 'idem-9', signature: 'f'.repeat(64) },
			now
		);
		expect(bad.ok).toBe(false);

		const alerts = await listActiveAlerts(db);
		expect(alerts.some((alert) => alert.kind === 'kuota-kritis')).toBe(true);
	});
});

describe('auth invite-only', () => {
	test('user pertama butuh token setup, berikutnya butuh undangan', async () => {
		const auth = createAuth(db);
		const rejected = await auth.api.signUpEmail({
			body: { name: 'Penyusup', email: 'penyusup@contoh.id', password: 'kata-sandi-kuat-123' },
			asResponse: true
		});
		expect(rejected.ok).toBe(false);

		const admin = await auth.api.signUpEmail({
			body: { name: 'Admin', email: 'admin@contoh.id', password: 'kata-sandi-kuat-123' },
			headers: new Headers({ 'x-setup-token': 'test-setup-token-1234' }),
			asResponse: true
		});
		expect(admin.ok).toBe(true);

		const noInvite = await auth.api.signUpEmail({
			body: { name: 'Tanpa Undangan', email: 'bebas@contoh.id', password: 'kata-sandi-kuat-123' },
			asResponse: true
		});
		expect(noInvite.ok).toBe(false);

		const inviteToken = await createInvite(db, 'anggota@contoh.id', 'member', null);
		const member = await auth.api.signUpEmail({
			body: { name: 'Anggota', email: 'anggota@contoh.id', password: 'kata-sandi-kuat-123' },
			headers: new Headers({ 'x-invite-token': inviteToken }),
			asResponse: true
		});
		expect(member.ok).toBe(true);

		const signIn = await auth.api.signInEmail({
			body: { email: 'admin@contoh.id', password: 'kata-sandi-kuat-123' },
			asResponse: true
		});
		expect(signIn.ok).toBe(true);
		const session = await auth.api.getSession({
			headers: new Headers({ cookie: cookieHeaderFromSetCookie(signIn.headers) })
		});
		expect(session?.user.email).toBe('admin@contoh.id');
		expect(session).not.toBeNull();
		expect((session?.user as { role?: string } | undefined)?.role).toBe('admin');
	});
});
