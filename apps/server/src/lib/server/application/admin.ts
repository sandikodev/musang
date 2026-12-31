import { and, count, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import * as v from 'valibot';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';
import {
	createInviteCore,
	createPairingTokenCore,
	revokePairingTokensCore
} from './invites-tokens';
import { addProfilesByEmail } from './profiles';
import {
	audit,
	configuredAlertChannels,
	EmailSchema,
	ProfileAccessRoleSchema,
	parseEmailList,
	UserRoleSchema
} from './shared';

/** Batas daftar admin yang dimuat ke halaman (terbaru/terurut lebih dulu). */
const ADMIN_LIST_LIMIT = 200;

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
	const rows = await db
		.select({
			id: schema.invites.id,
			email: schema.invites.email,
			role: schema.invites.role,
			usedAt: schema.invites.usedAt,
			revokedAt: schema.invites.revokedAt,
			expiresAt: schema.invites.expiresAt,
			createdAt: schema.invites.createdAt
		})
		.from(schema.invites)
		.orderBy(desc(schema.invites.createdAt))
		.limit(ADMIN_LIST_LIMIT);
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
	try {
		return await createInviteCore(db, actor.id, rawEmail, rawRole);
	} catch (error) {
		if (error instanceof Error && error.message.startsWith('Email tidak valid')) {
			throw new AdminError(error.message);
		}
		throw error;
	}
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
	const candidates = parseEmailList(rawInput);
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
		.select({
			email: schema.invites.email,
			usedAt: schema.invites.usedAt,
			revokedAt: schema.invites.revokedAt,
			expiresAt: schema.invites.expiresAt
		})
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
	const rows = await db
		.select({
			id: schema.pairingTokens.id,
			profileId: schema.pairingTokens.profileId,
			profileEmail: schema.monitoredProfiles.email,
			scope: schema.pairingTokens.scope,
			createdAt: schema.pairingTokens.createdAt,
			expiresAt: schema.pairingTokens.expiresAt,
			revokedAt: schema.pairingTokens.revokedAt,
			lastUsedAt: schema.pairingTokens.lastUsedAt
		})
		.from(schema.pairingTokens)
		.innerJoin(
			schema.monitoredProfiles,
			eq(schema.pairingTokens.profileId, schema.monitoredProfiles.id)
		)
		.orderBy(desc(schema.pairingTokens.createdAt))
		.limit(ADMIN_LIST_LIMIT);
	const now = Date.now();
	return rows.map((row) => ({
		id: row.id,
		profileId: row.profileId,
		profileEmail: row.profileEmail,
		scope: row.scope,
		createdAt: row.createdAt.getTime(),
		expiresAt: row.expiresAt?.getTime() ?? null,
		revokedAt: row.revokedAt?.getTime() ?? null,
		lastUsedAt: row.lastUsedAt?.getTime() ?? null,
		active: row.revokedAt === null && (row.expiresAt === null || row.expiresAt.getTime() > now)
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
		.select({ id: schema.monitoredProfiles.id, email: schema.monitoredProfiles.email })
		.from(schema.monitoredProfiles)
		.where(eq(schema.monitoredProfiles.id, profileId))
		.limit(1);
	const profile = profiles[0];
	if (!profile) throw new AdminError('Profil tidak ditemukan.', 404);
	return createPairingTokenCore(db, actor.id, profile);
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
	const revoked = await revokePairingTokensCore(db, actor.id, profileId, { audit: false });
	const created = await createPairingTokenAdmin(db, actor, profileId);
	await audit(db, actor.id, 'pairing-token-rotated', created.profileEmail, `${revoked}`);
	return { ...created, revoked };
}

// --- Akses per profil -------------------------------------------------------

export async function listUsersAndAccess(db: Db, actor: Actor) {
	requireAdmin(actor);
	const users = await db
		.select({
			id: schema.user.id,
			email: schema.user.email,
			name: schema.user.name,
			role: schema.user.role,
			twoFactorEnabled: schema.user.twoFactorEnabled
		})
		.from(schema.user)
		.orderBy(schema.user.email)
		.limit(ADMIN_LIST_LIMIT);
	const profiles = await db
		.select({
			id: schema.monitoredProfiles.id,
			email: schema.monitoredProfiles.email,
			label: schema.monitoredProfiles.label
		})
		.from(schema.monitoredProfiles)
		.orderBy(schema.monitoredProfiles.email)
		.limit(ADMIN_LIST_LIMIT);
	const access = await db
		.select({
			userId: schema.profileAccess.userId,
			profileId: schema.profileAccess.profileId,
			role: schema.profileAccess.role,
			createdAt: schema.profileAccess.createdAt
		})
		.from(schema.profileAccess);
	return {
		users: users.map((row) => ({ ...row, twoFactorEnabled: row.twoFactorEnabled === true })),
		profiles,
		access: access.map((row) => ({ ...row, createdAt: row.createdAt.getTime() }))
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
	const candidates = parseEmailList(rawInput);
	if (candidates.length > 100) {
		throw new AdminError('Maksimal 100 email per tambah akun.');
	}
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
	const channels = configuredAlertChannels();
	// Agregat di SQL: tabel delivery tidak pernah dimuat penuh ke memori.
	const now = new Date();
	const [
		byStateRows,
		byChannelRows,
		recentDeliveries,
		auditRows,
		settingRows,
		subscriptionRows,
		profileRows,
		userRows,
		activeInviteRows,
		activeTokenRows
	] = await Promise.all([
		db
			.select({ state: schema.alertDeliveries.state, value: count() })
			.from(schema.alertDeliveries)
			.groupBy(schema.alertDeliveries.state),
		db
			.select({ channel: schema.alertDeliveries.channel, value: count() })
			.from(schema.alertDeliveries)
			.groupBy(schema.alertDeliveries.channel),
		db
			.select({
				id: schema.alertDeliveries.id,
				channel: schema.alertDeliveries.channel,
				state: schema.alertDeliveries.state,
				attempts: schema.alertDeliveries.attempts,
				lastError: schema.alertDeliveries.lastError,
				createdAt: schema.alertDeliveries.createdAt,
				sentAt: schema.alertDeliveries.sentAt
			})
			.from(schema.alertDeliveries)
			.orderBy(desc(schema.alertDeliveries.createdAt))
			.limit(10),
		db
			.select({
				id: schema.auditLog.id,
				action: schema.auditLog.action,
				target: schema.auditLog.target,
				detail: schema.auditLog.detail,
				createdAt: schema.auditLog.createdAt
			})
			.from(schema.auditLog)
			.orderBy(desc(schema.auditLog.createdAt))
			.limit(30),
		db
			.select()
			.from(schema.settings)
			.where(
				inArray(schema.settings.key, [
					'last_sweep_at',
					'last_outbox_at',
					'last_backup_at',
					'last_restore_test_at'
				])
			),
		db.select({ value: count() }).from(schema.pushSubscriptions),
		// Ringkasan dari agregat SQL seluruh tabel, bukan daftar admin
		// yang dibatasi ADMIN_LIST_LIMIT (200) untuk ditampilkan.
		db.select({ value: count() }).from(schema.monitoredProfiles),
		db.select({ value: count() }).from(schema.user),
		db
			.select({ value: count() })
			.from(schema.invites)
			.where(
				and(
					isNull(schema.invites.usedAt),
					isNull(schema.invites.revokedAt),
					gt(schema.invites.expiresAt, now)
				)
			),
		db
			.select({ value: count() })
			.from(schema.pairingTokens)
			.where(
				and(
					isNull(schema.pairingTokens.revokedAt),
					or(isNull(schema.pairingTokens.expiresAt), gt(schema.pairingTokens.expiresAt, now))
				)
			)
	]);
	const byState: Record<string, number> = {};
	let total = 0;
	for (const row of byStateRows) {
		byState[row.state] = row.value;
		total += row.value;
	}
	const byChannel: Record<string, number> = {};
	for (const row of byChannelRows) byChannel[row.channel] = row.value;
	const settings = new Map(settingRows.map((row) => [row.key, row.value]));
	return {
		summary: {
			profiles: profileRows[0]?.value ?? 0,
			users: userRows[0]?.value ?? 0,
			activeInvites: activeInviteRows[0]?.value ?? 0,
			activeTokens: activeTokenRows[0]?.value ?? 0
		},
		outbox: {
			total,
			byState,
			byChannel,
			recent: recentDeliveries.map((row) => ({
				...row,
				createdAt: row.createdAt.getTime(),
				sentAt: row.sentAt?.getTime() ?? null
			}))
		},
		audit: auditRows.map((row) => ({ ...row, createdAt: row.createdAt.getTime() })),
		channels: {
			push: channels.push,
			pushSubscriptions: subscriptionRows[0]?.value ?? 0,
			telegram: channels.telegramChatId !== null,
			email: channels.emailTo !== null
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
