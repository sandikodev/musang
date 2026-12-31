import { eq } from 'drizzle-orm';
import { renderSVG } from 'uqr';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';
import { listOwnPushSubscriptions } from './push-subscriptions';

/** Apakah TOTP user ini sudah aktif (guard sebelum memulai enable). */
export async function isTwoFactorEnabled(db: Db, userId: string): Promise<boolean> {
	const rows = await db
		.select({ twoFactorEnabled: schema.user.twoFactorEnabled })
		.from(schema.user)
		.where(eq(schema.user.id, userId))
		.limit(1);
	return rows[0]?.twoFactorEnabled === true;
}

/**
 * Pesan kegagalan memulai TOTP sesuai penyebab dari Better Auth, bukan
 * selalu "kata sandi salah": hanya INVALID_PASSWORD yang berarti itu.
 */
export function totpEnableFailure(code: string | null): { status: number; error: string } {
	if (code === 'INVALID_PASSWORD') return { status: 401, error: 'Kata sandi salah.' };
	if (code === 'TOTP_ALREADY_ENABLED') {
		return { status: 409, error: 'TOTP sudah aktif untuk akun ini.' };
	}
	return { status: 400, error: 'Gagal menyiapkan TOTP. Coba lagi.' };
}

/** Data halaman keamanan akun: passkey, status TOTP, subscription push. */
export async function getSecurityPageData(db: Db, user: { id: string; email: string }) {
	const [passkeys, twoFactorEnabled, subscriptions] = await Promise.all([
		db
			.select({
				id: schema.passkey.id,
				name: schema.passkey.name,
				deviceType: schema.passkey.deviceType,
				backedUp: schema.passkey.backedUp,
				createdAt: schema.passkey.createdAt
			})
			.from(schema.passkey)
			.where(eq(schema.passkey.userId, user.id)),
		isTwoFactorEnabled(db, user.id),
		listOwnPushSubscriptions(db, user.id)
	]);
	return {
		email: user.email,
		twoFactorEnabled,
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
}

/**
 * QR TOTP dirender di server agar library QR tidak masuk bundle client;
 * URI/secret hanya dikembalikan ke pemilik sesi yang meminta.
 */
export function totpQrSvg(totpUri: string): string {
	return renderSVG(totpUri, { border: 2 });
}
