import { desiredAlerts, type ProfileSnapshot } from '@musang/core/quota';
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db';
import * as schema from '../schema';
import type { AlertChannels } from './shared';

/** Penerima alert profil: semua admin + pengguna yang diberi akses ke profil. */
export async function alertRecipientUserIds(db: Db, profileId: string): Promise<string[]> {
	const admins = await db
		.select({ id: schema.user.id })
		.from(schema.user)
		.where(eq(schema.user.role, 'admin'));
	const access = await db
		.select({ userId: schema.profileAccess.userId })
		.from(schema.profileAccess)
		.where(eq(schema.profileAccess.profileId, profileId));
	return [...new Set([...admins.map((row) => row.id), ...access.map((row) => row.userId)])];
}

/** Penerima untuk banyak profil sekaligus: dua query, bukan dua per profil. */
async function alertRecipientsByProfile(
	db: Db,
	profileIds: string[]
): Promise<Map<string, string[]>> {
	const admins = await db
		.select({ id: schema.user.id })
		.from(schema.user)
		.where(eq(schema.user.role, 'admin'));
	const adminIds = admins.map((row) => row.id);
	const access =
		profileIds.length > 0
			? await db
					.select({
						profileId: schema.profileAccess.profileId,
						userId: schema.profileAccess.userId
					})
					.from(schema.profileAccess)
					.where(inArray(schema.profileAccess.profileId, profileIds))
			: [];
	const byProfile = new Map<string, Set<string>>(
		profileIds.map((profileId) => [profileId, new Set(adminIds)])
	);
	for (const row of access) byProfile.get(row.profileId)?.add(row.userId);
	return new Map([...byProfile].map(([profileId, ids]) => [profileId, [...ids]]));
}

/** lastSeen alert aktif hanya ditulis ulang bila pesan berubah atau sudah >1 jam. */
const LAST_SEEN_THROTTLE_MS = 60 * 60 * 1000;

/**
 * Menyelaraskan alert aktif dengan kondisi profil dan menulis outbox per
 * penerima/subscription agar pengiriman idempoten dan tidak dobel.
 * Alert kritis dikirim ke kanal eksternal; alert lain cukup in-app.
 *
 * Aman dijalankan konkuren (sweep + check-in bersamaan): index parsial
 * alerts_active_dedupe + onConflictDoNothing membuat tepat satu alert aktif
 * per (profil, kind); yang kalah konflik memperbarui alert pemenang.
 */
export async function evaluateAlerts(
	db: Db,
	profiles: ProfileSnapshot[],
	now = Date.now(),
	channels: AlertChannels = { push: true, telegramChatId: null, emailTo: null }
): Promise<{ opened: number; resolved: number }> {
	if (profiles.length === 0) return { opened: 0, resolved: 0 };
	const profileIds = profiles.map((profile) => profile.profileId);
	// Satu query alert aktif untuk semua profil (bukan N+1 per profil).
	const activeRows = await db
		.select()
		.from(schema.alerts)
		.where(and(eq(schema.alerts.state, 'active'), inArray(schema.alerts.profileId, profileIds)));
	const activeByProfile = new Map<string, typeof activeRows>();
	for (const alert of activeRows) {
		const list = activeByProfile.get(alert.profileId) ?? [];
		list.push(alert);
		activeByProfile.set(alert.profileId, list);
	}

	// Penerima + subscription dimuat sekali, hanya bila ada alert kritis baru.
	type Recipients = {
		byProfile: Map<string, string[]>;
		subscriptionsByUser: Map<string, (typeof schema.pushSubscriptions.$inferSelect)[]>;
	};
	let recipientsCache: Recipients | null = null;
	async function loadRecipients(): Promise<Recipients> {
		if (recipientsCache) return recipientsCache;
		const byProfile = await alertRecipientsByProfile(db, profileIds);
		const recipientIds = [...new Set([...byProfile.values()].flat())];
		const subscriptions =
			recipientIds.length > 0
				? await db
						.select()
						.from(schema.pushSubscriptions)
						.where(inArray(schema.pushSubscriptions.userId, recipientIds))
				: [];
		const subscriptionsByUser = new Map<string, (typeof schema.pushSubscriptions.$inferSelect)[]>();
		for (const subscription of subscriptions) {
			const list = subscriptionsByUser.get(subscription.userId) ?? [];
			list.push(subscription);
			subscriptionsByUser.set(subscription.userId, list);
		}
		recipientsCache = { byProfile, subscriptionsByUser };
		return recipientsCache;
	}

	let opened = 0;
	const resolvedIds: string[] = [];
	for (const profile of profiles) {
		const desired = desiredAlerts(profile, now);
		const active = activeByProfile.get(profile.profileId) ?? [];
		for (const want of desired) {
			const existing = active.find((alert) => alert.kind === want.kind);
			if (existing) {
				const stale = now - existing.lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MS;
				if (existing.message !== want.message || stale) {
					await db
						.update(schema.alerts)
						.set({ lastSeenAt: new Date(now), message: want.message })
						.where(eq(schema.alerts.id, existing.id));
				}
				continue;
			}
			const alertId = crypto.randomUUID();
			const inserted = await db
				.insert(schema.alerts)
				.values({
					id: alertId,
					profileId: profile.profileId,
					kind: want.kind,
					state: 'active',
					message: want.message,
					firstSeenAt: new Date(now),
					lastSeenAt: new Date(now)
				})
				.onConflictDoNothing()
				.returning({ id: schema.alerts.id });
			if (!inserted[0]) {
				// Evaluasi konkuren lain sudah membuka alert ini: perbarui
				// lastSeen/pesan pemenang, jangan buat delivery dobel.
				await db
					.update(schema.alerts)
					.set({ lastSeenAt: new Date(now), message: want.message })
					.where(
						and(
							eq(schema.alerts.profileId, profile.profileId),
							eq(schema.alerts.kind, want.kind),
							eq(schema.alerts.state, 'active')
						)
					);
				continue;
			}

			const deliveries: (typeof schema.alertDeliveries.$inferInsert)[] = [
				{
					id: crypto.randomUUID(),
					alertId,
					channel: 'in-app',
					dedupeKey: `${alertId}:in-app`,
					state: 'sent',
					attempts: 1,
					createdAt: new Date(now),
					sentAt: new Date(now)
				}
			];
			if (want.kind === 'kuota-kritis') {
				if (channels.push) {
					const recipients = await loadRecipients();
					const recipientIds = recipients.byProfile.get(profile.profileId) ?? [];
					const subscriptions = recipientIds.flatMap(
						(userId) => recipients.subscriptionsByUser.get(userId) ?? []
					);
					if (subscriptions.length > 0) {
						for (const subscription of subscriptions) {
							deliveries.push({
								id: crypto.randomUUID(),
								alertId,
								channel: 'push',
								recipientUserId: subscription.userId,
								subscriptionId: subscription.id,
								target: subscription.endpoint,
								dedupeKey: `${alertId}:push:${subscription.id}`,
								state: 'pending',
								attempts: 0,
								nextAttemptAt: new Date(now),
								createdAt: new Date(now)
							});
						}
					} else {
						// Belum ada subscription: satu baris per penerima, diperluas
						// pengirim outbox begitu perangkat terdaftar.
						for (const recipientUserId of recipientIds) {
							deliveries.push({
								id: crypto.randomUUID(),
								alertId,
								channel: 'push',
								recipientUserId,
								dedupeKey: `${alertId}:push:user:${recipientUserId}`,
								state: 'pending',
								attempts: 0,
								nextAttemptAt: new Date(now),
								createdAt: new Date(now)
							});
						}
					}
				}
				if (channels.telegramChatId) {
					deliveries.push({
						id: crypto.randomUUID(),
						alertId,
						channel: 'telegram',
						target: channels.telegramChatId,
						dedupeKey: `${alertId}:telegram:${channels.telegramChatId}`,
						state: 'pending',
						attempts: 0,
						nextAttemptAt: new Date(now),
						createdAt: new Date(now)
					});
				}
				if (channels.emailTo) {
					deliveries.push({
						id: crypto.randomUUID(),
						alertId,
						channel: 'email',
						target: channels.emailTo,
						dedupeKey: `${alertId}:email:${channels.emailTo}`,
						state: 'pending',
						attempts: 0,
						nextAttemptAt: new Date(now),
						createdAt: new Date(now)
					});
				}
			}
			await db.insert(schema.alertDeliveries).values(deliveries).onConflictDoNothing();
			opened++;
		}
		for (const alert of active) {
			if (!desired.some((want) => want.kind === alert.kind)) resolvedIds.push(alert.id);
		}
	}
	if (resolvedIds.length > 0) {
		await db
			.update(schema.alerts)
			.set({ state: 'resolved', resolvedAt: new Date(now) })
			.where(inArray(schema.alerts.id, resolvedIds));
	}
	return { opened, resolved: resolvedIds.length };
}

export async function listActiveAlerts(db: Db, profileIds?: string[]) {
	if (profileIds && profileIds.length === 0) return [];
	return db
		.select()
		.from(schema.alerts)
		.where(
			profileIds
				? and(eq(schema.alerts.state, 'active'), inArray(schema.alerts.profileId, profileIds))
				: eq(schema.alerts.state, 'active')
		)
		.orderBy(schema.alerts.firstSeenAt);
}
