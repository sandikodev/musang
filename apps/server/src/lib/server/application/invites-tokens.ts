import { derivePairingSecret, formatPairingToken, sha256Hex } from '@musang/core/pairing';
import { and, eq, isNull } from 'drizzle-orm';
import * as v from 'valibot';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';
import { findProfileByEmail } from './profiles';
import { audit, parseEmail, UserRoleSchema } from './shared';

/**
 * Satu-satunya jalur pembuatan undangan + token pairing, dipakai halaman
 * admin maupun CLI. Validasi email/role dan audit log selalu sama; CLI
 * memakai actor null. Token mentah hanya dikembalikan sekali ke pemanggil,
 * DB menyimpan hash.
 */

export async function createInviteCore(
	db: Db,
	actorUserId: string | null,
	rawEmail: string,
	rawRole: string
): Promise<{ email: string; role: string; token: string; expiresAt: number }> {
	const email = parseEmail(rawEmail);
	const role = v.parse(UserRoleSchema, rawRole);
	const token = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
	const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
	await db.insert(schema.invites).values({
		id: crypto.randomUUID(),
		email,
		tokenHash: await sha256Hex(token),
		role,
		createdBy: actorUserId,
		expiresAt,
		createdAt: new Date()
	});
	await audit(db, actorUserId, 'invite-created', email, role);
	return { email, role, token, expiresAt: expiresAt.getTime() };
}

/** Undangan yang masih bisa dipakai untuk token mentah ini, bila ada. */
export async function findUsableInvite(db: Db, token: string) {
	const rows = await db
		.select()
		.from(schema.invites)
		.where(eq(schema.invites.tokenHash, await sha256Hex(token)))
		.limit(1);
	const invite = rows[0];
	if (!invite || invite.usedAt || invite.revokedAt || invite.expiresAt.getTime() < Date.now()) {
		return null;
	}
	return invite;
}

export async function createPairingTokenCore(
	db: Db,
	actorUserId: string | null,
	profile: { id: string; email: string }
): Promise<{ profileEmail: string; token: string }> {
	const tokenId = crypto.randomUUID();
	const secret = await derivePairingSecret(env().PAIRING_MASTER_SECRET, tokenId);
	await db.insert(schema.pairingTokens).values({
		id: tokenId,
		profileId: profile.id,
		tokenHash: await sha256Hex(secret),
		scope: 'checkin:write',
		createdAt: new Date()
	});
	await audit(db, actorUserId, 'pairing-token-created', profile.email);
	return { profileEmail: profile.email, token: formatPairingToken(tokenId, secret) };
}

/** Mencabut semua token aktif profil; mengembalikan jumlah yang baru dicabut. */
export async function revokePairingTokensCore(
	db: Db,
	actorUserId: string | null,
	profileId: string,
	options: { audit?: boolean } = {}
): Promise<number> {
	const rows = await db
		.update(schema.pairingTokens)
		.set({ revokedAt: new Date() })
		.where(
			and(eq(schema.pairingTokens.profileId, profileId), isNull(schema.pairingTokens.revokedAt))
		)
		.returning({ id: schema.pairingTokens.id });
	if (rows.length > 0 && options.audit !== false) {
		await audit(db, actorUserId, 'pairing-tokens-revoked', profileId, `${rows.length}`);
	}
	return rows.length;
}

// --- Pembungkus CLI (actor null) -------------------------------------------

export async function createInvite(
	db: Db,
	email: string,
	role: string,
	createdBy: string | null
): Promise<string> {
	const invite = await createInviteCore(db, createdBy, email, role);
	return invite.token;
}

export async function createPairingToken(db: Db, email: string): Promise<string> {
	const profile = await findProfileByEmail(db, email);
	if (!profile) throw new Error(`Profil ${email} tidak ditemukan. Tambahkan dulu emailnya.`);
	const created = await createPairingTokenCore(db, null, profile);
	return created.token;
}

export async function revokePairingTokens(db: Db, email: string): Promise<number> {
	const profile = await findProfileByEmail(db, email);
	if (!profile) throw new Error(`Profil ${email} tidak ditemukan.`);
	return revokePairingTokensCore(db, null, profile.id);
}
