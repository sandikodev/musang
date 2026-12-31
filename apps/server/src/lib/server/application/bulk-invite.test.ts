import { beforeAll, describe, expect, test } from 'bun:test';
import { sha256Hex } from '@musang/core/pairing';
import { eq } from 'drizzle-orm';
import { createDb, type Db } from '../db';
import { migrate } from '../migrate';
import * as schema from '../schema';
import { AdminError, createBulkInvitesAdmin, createInviteAdmin, MAX_BULK_INVITES } from './admin';

process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.SETUP_TOKEN = 'test-setup-token-1234';
process.env.PAIRING_MASTER_SECRET = 'test-pairing-secret-test-pairing-secret';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';

const admin = { id: 'admin-1', email: 'admin@contoh.id', role: 'admin' };
let db: Db;

async function seedUser(id: string, email: string, role: string) {
	const now = new Date();
	await db.insert(schema.user).values({
		id,
		name: email,
		email,
		role,
		createdAt: now,
		updatedAt: now
	});
}

beforeAll(async () => {
	const created = createDb(':memory:');
	db = created.db;
	migrate(created.sqlite);
	await seedUser(admin.id, admin.email, 'admin');
	await seedUser('user-1', 'sudah@contoh.id', 'member');
	// Undangan aktif yang sudah ada sebelum bulk.
	await createInviteAdmin(db, admin, 'aktif@contoh.id', 'member');
	// Undangan kedaluwarsa: email ini harus dapat undangan baru.
	await db.insert(schema.invites).values({
		id: 'invite-kedaluwarsa',
		email: 'kedaluwarsa@contoh.id',
		tokenHash: await sha256Hex('token-lama'),
		role: 'member',
		createdBy: admin.id,
		expiresAt: new Date(Date.now() - 60_000),
		createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000)
	});
});

describe('undangan massal', () => {
	test('buat per email, lewati pengguna/undangan aktif, laporkan invalid & duplikat', async () => {
		const result = await createBulkInvitesAdmin(
			db,
			admin,
			[
				'Baru@Contoh.id',
				'baru@contoh.id',
				'sudah@contoh.id',
				'aktif@contoh.id',
				'kedaluwarsa@contoh.id',
				'bukan-email',
				'juga@tidak valid'
			].join('\n'),
			'viewer'
		);
		expect(result.created.map((invite) => invite.email)).toEqual([
			'baru@contoh.id',
			'kedaluwarsa@contoh.id'
		]);
		expect(result.created.every((invite) => invite.role === 'viewer')).toBe(true);
		expect(result.skippedExistingUser).toEqual(['sudah@contoh.id']);
		expect(result.skippedActiveInvite).toEqual(['aktif@contoh.id']);
		expect(result.duplicates).toEqual(['baru@contoh.id']);
		expect(result.invalid).toEqual(['bukan-email', 'juga@tidak', 'valid']);

		// DB hanya menyimpan hash token, bukan token mentah.
		const first = result.created[0];
		if (!first) throw new Error('undangan pertama tidak ada');
		const rows = await db
			.select()
			.from(schema.invites)
			.where(eq(schema.invites.email, 'baru@contoh.id'));
		expect(rows).toHaveLength(1);
		expect(rows[0]?.tokenHash).toBe(await sha256Hex(first.token));
		expect(rows[0]?.tokenHash).not.toBe(first.token);

		// Audit log tertulis per undangan yang dibuat.
		const auditRows = await db
			.select()
			.from(schema.auditLog)
			.where(eq(schema.auditLog.action, 'invite-created'));
		expect(auditRows.map((row) => row.target)).toContain('baru@contoh.id');
		expect(auditRows.map((row) => row.target)).toContain('kedaluwarsa@contoh.id');
	});

	test('idempoten: tempelan yang sama kedua kali tidak membuat undangan baru', async () => {
		const result = await createBulkInvitesAdmin(
			db,
			admin,
			'baru@contoh.id\nkedaluwarsa@contoh.id\nsudah@contoh.id',
			'member'
		);
		expect(result.created).toEqual([]);
		expect(result.skippedActiveInvite).toEqual(['baru@contoh.id', 'kedaluwarsa@contoh.id']);
		expect(result.skippedExistingUser).toEqual(['sudah@contoh.id']);
	});

	test('bukan admin ditolak, peran tidak valid ditolak, daftar kosong aman', async () => {
		const member = { id: 'user-1', email: 'sudah@contoh.id', role: 'member' };
		await expect(createBulkInvitesAdmin(db, member, 'x@contoh.id', 'member')).rejects.toThrow(
			AdminError
		);
		await expect(createBulkInvitesAdmin(db, admin, 'x@contoh.id', 'superuser')).rejects.toThrow();
		const empty = await createBulkInvitesAdmin(db, admin, '  \n ', 'member');
		expect(empty.created).toEqual([]);
		expect(empty.invalid).toEqual([]);
	});

	test(`lebih dari ${MAX_BULK_INVITES} email ditolak sekaligus`, async () => {
		const many = Array.from(
			{ length: MAX_BULK_INVITES + 1 },
			(_, i) => `pengguna${i}@contoh.id`
		).join('\n');
		await expect(createBulkInvitesAdmin(db, admin, many, 'member')).rejects.toThrow(AdminError);
		const rows = await db
			.select()
			.from(schema.invites)
			.where(eq(schema.invites.email, 'pengguna0@contoh.id'));
		expect(rows).toHaveLength(0);
	});
});
