import { and, eq, inArray } from 'drizzle-orm';
import { desiredAlerts, type ProfileSnapshot } from '#lib/domain/quota';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';

export interface AlertChannels {
	push: boolean;
	telegramChatId: string | null;
	emailTo: string | null;
}

export function configuredAlertChannels(): AlertChannels {
	const config = env();
	return {
		push: Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY),
		telegramChatId:
			config.TELEGRAM_BOT_TOKEN && config.TELEGRAM_CHAT_ID ? config.TELEGRAM_CHAT_ID : null,
		emailTo: config.EMAIL_WEBHOOK_URL && config.EMAIL_ALERT_TO ? config.EMAIL_ALERT_TO : null
	};
}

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

async function insertDelivery(
	db: Db,
	values: typeof schema.alertDeliveries.$inferInsert
): Promise<void> {
	await db.insert(schema.alertDeliveries).values(values).onConflictDoNothing();
}

/**
 * Menyelaraskan alert aktif dengan kondisi profil dan menulis outbox per
 * penerima/subscription agar pengiriman idempoten dan tidak dobel.
 * Alert kritis dikirim ke kanal eksternal; alert lain cukup in-app.
 */
export async function evaluateAlerts(
	db: Db,
	profiles: ProfileSnapshot[],
	now = Date.now(),
	channels: AlertChannels = { push: true, telegramChatId: null, emailTo: null }
): Promise<{ opened: number; resolved: number }> {
	let opened = 0;
	let resolved = 0;
	for (const profile of profiles) {
		const desired = desiredAlerts(profile, now);
		const active = await db
			.select()
			.from(schema.alerts)
			.where(
				and(eq(schema.alerts.profileId, profile.profileId), eq(schema.alerts.state, 'active'))
			);
		for (const want of desired) {
			const existing = active.find((alert) => alert.kind === want.kind);
			if (existing) {
				await db
					.update(schema.alerts)
					.set({ lastSeenAt: new Date(now), message: want.message })
					.where(eq(schema.alerts.id, existing.id));
				continue;
			}
			const alertId = crypto.randomUUID();
			await db.insert(schema.alerts).values({
				id: alertId,
				profileId: profile.profileId,
				kind: want.kind,
				state: 'active',
				message: want.message,
				firstSeenAt: new Date(now),
				lastSeenAt: new Date(now)
			});
			await insertDelivery(db, {
				id: crypto.randomUUID(),
				alertId,
				channel: 'in-app',
				dedupeKey: `${alertId}:in-app`,
				state: 'sent',
				attempts: 1,
				createdAt: new Date(now),
				sentAt: new Date(now)
			});
			if (want.kind === 'kuota-kritis') {
				if (channels.push) {
					const recipientIds = await alertRecipientUserIds(db, profile.profileId);
					const subscriptions =
						recipientIds.length > 0
							? await db
									.select()
									.from(schema.pushSubscriptions)
									.where(inArray(schema.pushSubscriptions.userId, recipientIds))
							: [];
					if (subscriptions.length > 0) {
						for (const subscription of subscriptions) {
							await insertDelivery(db, {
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
							await insertDelivery(db, {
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
					await insertDelivery(db, {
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
					await insertDelivery(db, {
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
			opened++;
		}
		for (const alert of active) {
			if (!desired.some((want) => want.kind === alert.kind)) {
				await db
					.update(schema.alerts)
					.set({ state: 'resolved', resolvedAt: new Date(now) })
					.where(eq(schema.alerts.id, alert.id));
				resolved++;
			}
		}
	}
	return { opened, resolved };
}

export async function listActiveAlerts(db: Db) {
	return db
		.select()
		.from(schema.alerts)
		.where(eq(schema.alerts.state, 'active'))
		.orderBy(schema.alerts.firstSeenAt);
}
