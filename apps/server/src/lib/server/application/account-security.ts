import { eq } from 'drizzle-orm';
import { renderSVG } from 'uqr';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';
import { listOwnPushSubscriptions } from './push-subscriptions';

/** Data halaman keamanan akun: passkey, status TOTP, subscription push. */
export async function getSecurityPageData(db: Db, user: { id: string; email: string }) {
	const [passkeys, users, subscriptions] = await Promise.all([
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
		db
			.select({ twoFactorEnabled: schema.user.twoFactorEnabled })
			.from(schema.user)
			.where(eq(schema.user.id, user.id))
			.limit(1),
		listOwnPushSubscriptions(db, user.id)
	]);
	return {
		email: user.email,
		twoFactorEnabled: users[0]?.twoFactorEnabled === true,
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
