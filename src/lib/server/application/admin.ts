import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import * as v from 'valibot';
import { derivePairingSecret, formatPairingToken, sha256Hex } from '#lib/domain/pairing';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';
import { addProfilesByEmail } from './profiles';

export interface Actor {
	id: string;
	email: string;
	role: string;
}

export class AdminError extends Error {
	status: number;
	constructor(message: string, status = 400) {
		super(message);
		this.status = status;
	}
}

/** Gerbang admin di server: semua use-case admin wajib lewat sini. */
export function requireAdmin(actor: Actor | null | undefined): Actor {
	if (!actor) throw new AdminError('Harus masuk dulu.', 401);
	if (actor.role !== 'admin') throw new AdminError('Hanya admin yang boleh melakukan ini.', 403);
	return actor;
}

export async function audit(
	db: Db,
	actorUserId: string | null,
	action: string,
	target: string | null,
	detail: string | null = null
): Promise<void> {
	await db.insert(schema.auditLog).values({
		id: crypto.randomUUID(),
		actorUserId,
		action,
		target,
		detail,
		createdAt: new Date()
	});
}

export const UserRoleSchema = v.picklist(['admin', 'member', 'viewer']);
export const ProfileAccessRoleSchema = v.picklist(['member', 'viewer']);
export const EmailSchema = v.pipe(v.string(), v.trim(), v.toLowerCase(), v.email());

function parseEmail(raw: string): string {
	const parsed = v.safeParse(EmailSchema, raw);
	if (!parsed.success) throw new AdminError(`Email tidak valid: ${raw}`);
	return parsed.output;
}

// --- Undangan -------------------------------------------------------------

export type InviteStatus = 'aktif' | 'terpakai' | 'dicabut' | 'kedaluwarsa';

export function inviteStatus(
	invite: { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
	now = Date.now()
): InviteStatus {
	if (invite.usedAt) return 'terpakai';
	if (invite.revokedAt) return 'dicabut';
	if (invite.expiresAt.getTime() < now) return 'kedaluwarsa';
	return 'aktif';
}

export async function listInvites(db: Db, actor: Actor) {
	requireAdmin(actor);
	const rows = await db.select().from(schema.invites).orderBy(desc(schema.invites.createdAt));
	const now = Date.now();
	return rows.map((row) => ({
		id: row.id,
		email: row.email,
		role: row.role,
		status: inviteStatus(row, now),
		expiresAt: row.expiresAt.getTime(),
		createdAt: row.createdAt.getTime()
	}));
}

/** Token undangan mentah hanya dikembalikan sekali ke pemanggil; DB menyimpan hash. */
export async function createInviteAdmin(
	db: Db,
	actor: Actor,
	rawEmail: string,
	rawRole: string
): Promise<{ email: string; role: string; token: string; expiresAt: number }> {
	requireAdmin(actor);
	const email = parseEmail(rawEmail);
	const role = v.parse(UserRoleSchema, rawRole);
	const token = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
	const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
	await db.insert(schema.invites).values({
		id: crypto.randomUUID(),
		email,
		tokenHash: await sha256Hex(token),
		role,
		createdBy: actor.id,
		expiresAt,
		createdAt: new Date()
	});
	await audit(db, actor.id, 'invite-created', email, role);
	return { email, role, token, expiresAt: expiresAt.getTime() };
}

export interface BulkInviteResult {
	created: { email: string; role: string; token: string; expiresAt: number }[];
	skippedExistingUser: string[];
	skippedActiveInvite: string[];
	duplicates: string[];
	invalid: string[];
}

export const MAX_BULK_INVITES = 100;

/**
 * Undangan massal dari daftar email tempelan (pola sama seperti tambah akun):
 * satu undangan sekali pakai per email, idempoten — email yang sudah jadi
 * pengguna atau masih punya undangan aktif dilewati, duplikat dalam tempelan
 * dihitung sekali, email tidak valid dilaporkan. Token mentah tiap undangan
 * hanya dikembalikan sekali ke pemanggil; DB menyimpan hash (lihat
 * createInviteAdmin, yang juga menulis audit log per undangan).
 */
export async function createBulkInvitesAdmin(
	db: Db,
	actor: Actor,
	rawInput: string,
	rawRole: string
): Promise<BulkInviteResult> {
	requireAdmin(actor);
	const role = v.parse(UserRoleSchema, rawRole);
	const candidates = rawInput.split(/[\s,;]+/).filter(Boolean);
	if (candidates.length > MAX_BULK_INVITES) {
		throw new AdminError(`Maksimal ${MAX_BULK_INVITES} email per undangan massal.`);
	}
	const result: BulkInviteResult = {
		created: [],
		skippedExistingUser: [],
		skippedActiveInvite: [],
		duplicates: [],
		invalid: []
	};
	const seen = new Set<string>();
	const emails: string[] = [];
	for (const candidate of candidates) {
		const parsed = v.safeParse(EmailSchema, candidate);
		if (!parsed.success) {
			if (!result.invalid.includes(candidate)) result.invalid.push(candidate);
			continue;
		}
		if (seen.has(parsed.output)) {
			result.duplicates.push(parsed.output);
			continue;
		}
		seen.add(parsed.output);
		emails.push(parsed.output);
	}
	if (emails.length === 0) return result;

	const existingUsers = await db
		.select({ email: schema.user.email })
		.from(schema.user)
		.where(inArray(schema.user.email, emails));
	const existingUserEmails = new Set(existingUsers.map((row) => row.email.toLowerCase()));
	const inviteRows = await db
		.select()
		.from(schema.invites)
		.where(inArray(schema.invites.email, emails));
	const now = Date.now();
	const activeInviteEmails = new Set(
		inviteRows
			.filter((row) => inviteStatus(row, now) === 'aktif')
			.map((row) => row.email.toLowerCase())
	);

	for (const email of emails) {
		if (existingUserEmails.has(email)) {
			result.skippedExistingUser.push(email);
			continue;
		}
		if (activeInviteEmails.has(email)) {
			result.skippedActiveInvite.push(email);
			continue;
		}
		result.created.push(await createInviteAdmin(db, actor, email, role));
	}
	return result;
}

export async function revokeInvite(db: Db, actor: Actor, inviteId: string): Promise<boolean> {
	requireAdmin(actor);
	const rows = await db
		.update(schema.invites)
		.set({ revokedAt: new Date() })
		.where(
			and(
				eq(schema.invites.id, inviteId),
				isNull(schema.invites.usedAt),
				isNull(schema.invites.revokedAt)
			)
		)
		.returning({ id: schema.invites.id, email: schema.invites.email });
	if (rows[0]) await audit(db, actor.id, 'invite-revoked', rows[0].email);
	return rows.length > 0;
}

// --- Token pairing ----------------------------------------------------------

export async function listPairingTokens(db: Db, actor: Actor) {
	requireAdmin(actor);
	const profiles = await db.select().from(schema.monitoredProfiles);
	const emailById = new Map(profiles.map((profile) => [profile.id, profile.email]));
	const rows = await db
		.select()
		.from(schema.pairingTokens)
		.orderBy(desc(schema.pairingTokens.createdAt));
	return rows.map((row) => ({
		id: row.id,
		profileId: row.profileId,
		profileEmail: emailById.get(row.profileId) ?? row.profileId,
		scope: row.scope,
		createdAt: row.createdAt.getTime(),
		expiresAt: row.expiresAt?.getTime() ?? null,
		revokedAt: row.revokedAt?.getTime() ?? null,
		lastUsedAt: row.lastUsedAt?.getTime() ?? null,
		active:
			row.revokedAt === null && (row.expiresAt === null || row.expiresAt.getTime() > Date.now())
	}));
}

/** Secret token hanya dikembalikan sekali; DB hanya menyimpan hash SHA-256. */
export async function createPairingTokenAdmin(
	db: Db,
	actor: Actor,
	profileId: string
): Promise<{ profileEmail: string; token: string }> {
	requireAdmin(actor);
	const profiles = await db
		.select()
		.from(schema.monitoredProfiles)
		.where(eq(schema.monitoredProfiles.id, profileId))
		.limit(1);
	const profile = profiles[0];
	if (!profile) throw new AdminError('Profil tidak ditemukan.', 404);
	const tokenId = crypto.randomUUID();
	const secret = await derivePairingSecret(env().PAIRING_MASTER_SECRET, tokenId);
	await db.insert(schema.pairingTokens).values({
		id: tokenId,
		profileId: profile.id,
		tokenHash: await sha256Hex(secret),
		scope: 'checkin:write',
		createdAt: new Date()
	});
	await audit(db, actor.id, 'pairing-token-created', profile.email);
	return { profileEmail: profile.email, token: formatPairingToken(tokenId, secret) };
}

export async function revokePairingToken(db: Db, actor: Actor, tokenId: string): Promise<boolean> {
	requireAdmin(actor);
	const rows = await db
		.update(schema.pairingTokens)
		.set({ revokedAt: new Date() })
		.where(and(eq(schema.pairingTokens.id, tokenId), isNull(schema.pairingTokens.revokedAt)))
		.returning({ id: schema.pairingTokens.id, profileId: schema.pairingTokens.profileId });
	if (rows[0]) await audit(db, actor.id, 'pairing-token-revoked', rows[0].profileId);
	return rows.length > 0;
}

/** Rotasi: cabut semua token aktif profil, lalu buat satu token baru. */
export async function rotatePairingToken(
	db: Db,
	actor: Actor,
	profileId: string
): Promise<{ profileEmail: string; token: string; revoked: number }> {
	requireAdmin(actor);
	const revoked = await db
		.update(schema.pairingTokens)
		.set({ revokedAt: new Date() })
		.where(
			and(eq(schema.pairingTokens.profileId, profileId), isNull(schema.pairingTokens.revokedAt))
		)
		.returning({ id: schema.pairingTokens.id });
	const created = await createPairingTokenAdmin(db, actor, profileId);
	await audit(db, actor.id, 'pairing-token-rotated', created.profileEmail, `${revoked.length}`);
	return { ...created, revoked: revoked.length };
}

// --- Akses per profil -------------------------------------------------------

export async function listUsersAndAccess(db: Db, actor: Actor) {
	requireAdmin(actor);
	const users = await db.select().from(schema.user).orderBy(schema.user.email);
	const profiles = await db
		.select()
		.from(schema.monitoredProfiles)
		.orderBy(schema.monitoredProfiles.email);
	const access = await db.select().from(schema.profileAccess);
	return {
		users: users.map((row) => ({
			id: row.id,
			email: row.email,
			name: row.name,
			role: row.role,
			twoFactorEnabled: row.twoFactorEnabled === true
		})),
		profiles: profiles.map((row) => ({ id: row.id, email: row.email, label: row.label })),
		access: access.map((row) => ({
			userId: row.userId,
			profileId: row.profileId,
			role: row.role,
			createdAt: row.createdAt.getTime()
		}))
	};
}

export async function grantProfileAccess(
	db: Db,
	actor: Actor,
	userId: string,
	profileId: string,
	rawRole: string
): Promise<void> {
	requireAdmin(actor);
	const role = v.parse(ProfileAccessRoleSchema, rawRole);
	const targetUser = (
		await db.select().from(schema.user).where(eq(schema.user.id, userId)).limit(1)
	)[0];
	const profile = (
		await db
			.select()
			.from(schema.monitoredProfiles)
			.where(eq(schema.monitoredProfiles.id, profileId))
			.limit(1)
	)[0];
	if (!targetUser || !profile) throw new AdminError('Pengguna atau profil tidak ditemukan.', 404);
	await db
		.insert(schema.profileAccess)
		.values({ userId, profileId, role, createdAt: new Date() })
		.onConflictDoUpdate({
			target: [schema.profileAccess.userId, schema.profileAccess.profileId],
			set: { role }
		});
	await audit(db, actor.id, 'profile-access-granted', profile.email, `${targetUser.email}:${role}`);
}

export async function revokeProfileAccess(
	db: Db,
	actor: Actor,
	userId: string,
	profileId: string
): Promise<boolean> {
	requireAdmin(actor);
	const rows = await db
		.delete(schema.profileAccess)
		.where(
			and(eq(schema.profileAccess.userId, userId), eq(schema.profileAccess.profileId, profileId))
		)
		.returning({ userId: schema.profileAccess.userId });
	if (rows[0]) await audit(db, actor.id, 'profile-access-revoked', profileId, userId);
	return rows.length > 0;
}

// --- Tambah akun cukup daftar email ----------------------------------------

export async function addAccountsAdmin(
	db: Db,
	actor: Actor,
	rawInput: string
): Promise<{ added: string[]; existing: string[]; invalid: string[] }> {
	requireAdmin(actor);
	const candidates = rawInput.split(/[\s,;]+/).filter(Boolean);
	const valid: string[] = [];
	const invalid: string[] = [];
	for (const candidate of candidates) {
		const parsed = v.safeParse(EmailSchema, candidate);
		if (parsed.success) valid.push(parsed.output);
		else invalid.push(candidate);
	}
	const result = await addProfilesByEmail(db, valid);
	if (result.added.length > 0) {
		await audit(db, actor.id, 'profiles-added', result.added.join(','), `${result.added.length}`);
	}
	return { ...result, invalid };
}

// --- Ringkasan audit / outbox / backup --------------------------------------

export async function adminOverview(db: Db, actor: Actor) {
	requireAdmin(actor);
	const config = env();
	const deliveries = await db.select().from(schema.alertDeliveries);
	const byState: Record<string, number> = {};
	const byChannel: Record<string, number> = {};
	for (const row of deliveries) {
		byState[row.state] = (byState[row.state] ?? 0) + 1;
		byChannel[row.channel] = (byChannel[row.channel] ?? 0) + 1;
	}
	const recentDeliveries = [...deliveries]
		.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
		.slice(0, 10)
		.map((row) => ({
			id: row.id,
			channel: row.channel,
			state: row.state,
			attempts: row.attempts,
			lastError: row.lastError,
			createdAt: row.createdAt.getTime(),
			sentAt: row.sentAt?.getTime() ?? null
		}));
	const auditRows = await db
		.select()
		.from(schema.auditLog)
		.orderBy(desc(schema.auditLog.createdAt))
		.limit(30);
	const settingRows = await db.select().from(schema.settings);
	const settings = new Map(settingRows.map((row) => [row.key, row.value]));
	const subscriptions = await db.select().from(schema.pushSubscriptions);
	return {
		outbox: { total: deliveries.length, byState, byChannel, recent: recentDeliveries },
		audit: auditRows.map((row) => ({
			id: row.id,
			action: row.action,
			target: row.target,
			detail: row.detail,
			createdAt: row.createdAt.getTime()
		})),
		channels: {
			push: Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY),
			pushSubscriptions: subscriptions.length,
			telegram: Boolean(config.TELEGRAM_BOT_TOKEN && config.TELEGRAM_CHAT_ID),
			email: Boolean(config.EMAIL_WEBHOOK_URL && config.EMAIL_ALERT_TO)
		},
		backup: {
			litestreamConfigured: Boolean(config.LITESTREAM_REPLICA_URL),
			lastSweepAt: settings.get('last_sweep_at') ?? null,
			lastOutboxAt: settings.get('last_outbox_at') ?? null,
			lastBackupAt: settings.get('last_backup_at') ?? null,
			lastRestoreTestAt: settings.get('last_restore_test_at') ?? null
		}
	};
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
	await db
		.insert(schema.settings)
		.values({ key, value, updatedAt: new Date() })
		.onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
}
