import { eq } from 'drizzle-orm';
import { derivePairingSecret, formatPairingToken, sha256Hex } from '#lib/domain/pairing';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';
import { findProfileByEmail } from './profiles';

/** Membuat token pairing baru; token mentah hanya ditampilkan sekali oleh pemanggil. */
export async function createPairingToken(db: Db, email: string): Promise<string> {
	const profile = await findProfileByEmail(db, email);
	if (!profile) throw new Error(`Profil ${email} tidak ditemukan. Tambahkan dulu emailnya.`);
	const tokenId = crypto.randomUUID();
	const secret = await derivePairingSecret(env().PAIRING_MASTER_SECRET, tokenId);
	await db.insert(schema.pairingTokens).values({
		id: tokenId,
		profileId: profile.id,
		tokenHash: await sha256Hex(secret),
		scope: 'checkin:write',
		createdAt: new Date()
	});
	return formatPairingToken(tokenId, secret);
}

export async function revokePairingTokens(db: Db, email: string): Promise<number> {
	const profile = await findProfileByEmail(db, email);
	if (!profile) throw new Error(`Profil ${email} tidak ditemukan.`);
	const rows = await db
		.update(schema.pairingTokens)
		.set({ revokedAt: new Date() })
		.where(eq(schema.pairingTokens.profileId, profile.id))
		.returning({ id: schema.pairingTokens.id });
	return rows.length;
}

export async function createInvite(
	db: Db,
	email: string,
	role: string,
	createdBy: string | null
): Promise<string> {
	const token = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
	await db.insert(schema.invites).values({
		id: crypto.randomUUID(),
		email: email.trim().toLowerCase(),
		tokenHash: await sha256Hex(token),
		role,
		createdBy,
		expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
		createdAt: new Date()
	});
	return token;
}
