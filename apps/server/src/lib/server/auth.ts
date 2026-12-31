import { passkey } from '@better-auth/passkey';
import { sha256Hex, timingSafeEqualHex } from '@musang/core/pairing';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { twoFactor } from 'better-auth/plugins/two-factor';
import { count, eq } from 'drizzle-orm';
import {
	claimInviteUse,
	claimSetupAdmin,
	clearSetupClaim,
	isSetupAdminClaim,
	setupClaimEmail
} from './application/auth-claims';
import { audit } from './application/shared';
import { type Db, getDb } from './db';
import { env } from './env';
import * as schema from './schema';

export const INVITE_COOKIE = 'undangan';
export const SETUP_COOKIE = 'setup_token';

export function cookieValue(headers: Headers | undefined, name: string): string | null {
	const raw = headers?.get('cookie');
	if (!raw) return null;
	for (const part of raw.split(';')) {
		const [key, ...rest] = part.trim().split('=');
		if (key === name) return decodeURIComponent(rest.join('='));
	}
	return null;
}

async function userCount(db: Db): Promise<number> {
	const rows = await db.select({ value: count() }).from(schema.user);
	return rows[0]?.value ?? 0;
}

/**
 * Invite-only ditegakkan di hook pembuatan user Better Auth:
 * - user pertama (pemilik) dibuat lewat /setup saat nol user; SETUP_TOKEN
 *   hanya diwajibkan bila env-nya diset (hardening opsional, ADR 0009);
 * - user berikutnya hanya dengan token undangan sekali pakai yang cocok emailnya.
 * Registrasi publik tanpa undangan selalu ditolak di server.
 * `setupTokenOverride` hanya untuk test: null = tanpa token, string = token itu.
 */
export function createAuth(db: Db, setupTokenOverride?: string | null) {
	const config = env();
	const setupToken = setupTokenOverride === undefined ? config.SETUP_TOKEN : setupTokenOverride;
	const url = new URL(config.BETTER_AUTH_URL);
	return betterAuth({
		database: drizzleAdapter(db, { provider: 'sqlite', schema }),
		secret: config.BETTER_AUTH_SECRET,
		baseURL: config.BETTER_AUTH_URL,
		trustedOrigins: [config.BETTER_AUTH_URL],
		emailAndPassword: { enabled: true, minPasswordLength: 12 },
		user: {
			additionalFields: {
				role: { type: 'string', required: false, defaultValue: 'member', input: false }
			}
		},
		session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
		rateLimit: { enabled: true, window: 60, max: 30 },
		advanced: { useSecureCookies: url.protocol === 'https:' },
		plugins: [
			twoFactor({ issuer: 'Musang Online' }),
			passkey({ rpID: url.hostname, rpName: 'Musang Online', origin: config.BETTER_AUTH_URL })
		],
		databaseHooks: {
			user: {
				create: {
					before: async (newUser, context) => {
						const headers = (context as { headers?: Headers } | null)?.headers;
						const total = await userCount(db);
						if (total === 0) {
							if (setupToken) {
								const provided =
									headers?.get('x-setup-token') ?? cookieValue(headers, SETUP_COOKIE) ?? '';
								const ok = timingSafeEqualHex(
									await sha256Hex(provided),
									await sha256Hex(setupToken)
								);
								if (!ok) return false;
							}
							// Klaim atomik admin pertama: pendaftaran konkuren dengan
							// token setup yang sama hanya satu yang boleh lanjut.
							if (!(await claimSetupAdmin(db, newUser.email))) return false;
							return;
						}
						const token =
							headers?.get('x-invite-token') ?? cookieValue(headers, INVITE_COOKIE) ?? '';
						if (!token) return false;
						const tokenHash = await sha256Hex(token);
						const rows = await db
							.select()
							.from(schema.invites)
							.where(eq(schema.invites.tokenHash, tokenHash))
							.limit(1);
						const invite = rows[0];
						if (
							!invite ||
							invite.usedAt ||
							invite.revokedAt ||
							invite.expiresAt.getTime() < Date.now()
						)
							return false;
						if (invite.email.toLowerCase() !== newUser.email.toLowerCase()) return false;
						return;
					},
					after: async (createdUser, context) => {
						const headers = (context as { headers?: Headers } | null)?.headers;
						const total = await userCount(db);
						const claimEmail = await setupClaimEmail(db);
						const isSetupAdmin = isSetupAdminClaim(total, claimEmail, createdUser.email);
						if (isSetupAdmin) {
							await db
								.update(schema.user)
								.set({ role: 'admin' })
								.where(eq(schema.user.id, createdUser.id));
						}
						// Klaim setup sekali pakai: bersihkan setelah admin pertama
						// jadi, dan juga klaim basi bila instance sudah punya user
						// lain, agar email yang sama tidak terangkat lagi nanti.
						if (isSetupAdmin || (claimEmail !== null && total > 1)) {
							await clearSetupClaim(db);
						}
						const token =
							headers?.get('x-invite-token') ?? cookieValue(headers, INVITE_COOKIE) ?? '';
						if (token) {
							const tokenHash = await sha256Hex(token);
							const rows = await db
								.select()
								.from(schema.invites)
								.where(eq(schema.invites.tokenHash, tokenHash))
								.limit(1);
							const invite = rows[0];
							// Klaim undangan atomik: hanya pemenang yang dapat role
							// undangan; yang kalah tetap member biasa.
							if (invite && (await claimInviteUse(db, invite.id))) {
								await db
									.update(schema.user)
									.set({ role: invite.role })
									.where(eq(schema.user.id, createdUser.id));
							}
						}
						await audit(
							db,
							createdUser.id,
							isSetupAdmin ? 'setup-admin' : 'invite-accepted',
							createdUser.email
						);
					}
				}
			}
		}
	});
}

let singleton: ReturnType<typeof createAuth> | null = null;

export function auth() {
	if (!singleton) singleton = createAuth(getDb());
	return singleton;
}

export type SessionUser = { id: string; email: string; name: string; role: string };
