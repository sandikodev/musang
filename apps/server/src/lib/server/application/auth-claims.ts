import { and, count, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db';
import * as schema from '../schema';

/**
 * Klaim atomik untuk hook Better Auth (setup admin pertama + undangan
 * sekali pakai). Dua pendaftaran konkuren tidak boleh sama-sama menang:
 * penanda di tabel settings / update bersyarat usedAt IS NULL yang
 * memutuskan, bukan baca-lalu-tulis.
 */

const SETUP_CLAIM_KEY = 'setup_admin_claimed';
/** Klaim setup yang ditinggalkan (pendaftaran gagal di tengah) boleh diambil alih. */
const SETUP_CLAIM_TTL_MS = 10 * 60 * 1000;

export async function hasAnyUser(db: Db): Promise<boolean> {
	const rows = await db.select({ value: count() }).from(schema.user);
	return (rows[0]?.value ?? 0) > 0;
}

function claimValue(email: string, now: number): string {
	return `${email.toLowerCase()}|${now}`;
}

/**
 * Mengklaim peran admin pertama untuk email ini. Pemenang pertama yang
 * menang; retry email yang sama tetap boleh (pendaftaran bisa gagal
 * validasi setelah klaim), email lain ditolak sampai klaim kedaluwarsa.
 */
export async function claimSetupAdmin(db: Db, email: string, now = Date.now()): Promise<boolean> {
	const value = claimValue(email, now);
	const inserted = await db
		.insert(schema.settings)
		.values({ key: SETUP_CLAIM_KEY, value, updatedAt: new Date(now) })
		.onConflictDoNothing()
		.returning({ key: schema.settings.key });
	if (inserted[0]) return true;

	const rows = await db
		.select()
		.from(schema.settings)
		.where(eq(schema.settings.key, SETUP_CLAIM_KEY))
		.limit(1);
	const existing = rows[0]?.value ?? '';
	const [claimedEmail, claimedAtRaw] = existing.split('|');
	if (claimedEmail === email.toLowerCase()) return true;
	const claimedAt = Number(claimedAtRaw ?? 0);
	if (now - claimedAt < SETUP_CLAIM_TTL_MS) return false;
	// Ambil alih klaim basi secara bersyarat: hanya satu pengambil yang menang.
	const taken = await db
		.update(schema.settings)
		.set({ value, updatedAt: new Date(now) })
		.where(and(eq(schema.settings.key, SETUP_CLAIM_KEY), eq(schema.settings.value, existing)))
		.returning({ key: schema.settings.key });
	return taken.length > 0;
}

/**
 * Apakah user yang baru dibuat adalah admin setup pertama. Hanya user
 * pertama (total === 1) yang boleh; klaim lama yang tertinggal di settings
 * tidak boleh mengangkat undangan member di kemudian hari (mis. admin
 * pertama dihapus lalu email yang sama diundang lagi sebagai member).
 */
export function isSetupAdminClaim(
	total: number,
	claimEmail: string | null,
	email: string
): boolean {
	return total === 1 && (claimEmail === null || claimEmail === email.toLowerCase());
}

/** Menghapus klaim setup: setelah admin pertama jadi, klaim tidak hidup lagi. */
export async function clearSetupClaim(db: Db): Promise<void> {
	await db.delete(schema.settings).where(eq(schema.settings.key, SETUP_CLAIM_KEY));
}

/** Email pemenang klaim setup, bila ada. */
export async function setupClaimEmail(db: Db): Promise<string | null> {
	const rows = await db
		.select()
		.from(schema.settings)
		.where(eq(schema.settings.key, SETUP_CLAIM_KEY))
		.limit(1);
	const value = rows[0]?.value;
	if (!value) return null;
	return value.split('|')[0] ?? null;
}

/**
 * Menandai undangan terpakai secara atomik. Mengembalikan true hanya untuk
 * pemanggil yang benar-benar mengubah usedAt dari NULL.
 */
export async function claimInviteUse(db: Db, inviteId: string, now = Date.now()): Promise<boolean> {
	const rows = await db
		.update(schema.invites)
		.set({ usedAt: new Date(now) })
		.where(
			and(
				eq(schema.invites.id, inviteId),
				isNull(schema.invites.usedAt),
				isNull(schema.invites.revokedAt)
			)
		)
		.returning({ id: schema.invites.id });
	return rows.length > 0;
}
