import { and, eq } from 'drizzle-orm';
import { desiredAlerts, type ProfileSnapshot } from '#lib/domain/quota';
import type { Db } from '../db';
import * as schema from '../schema';

/**
 * Menyelaraskan alert aktif dengan kondisi profil: buat alert baru + outbox
 * in-app bila kondisi muncul, tandai resolved bila kondisi hilang.
 * Pengiriman push/telegram adalah Fase 4; baris outbox-nya sudah disiapkan.
 */
export async function evaluateAlerts(
	db: Db,
	profiles: ProfileSnapshot[],
	now = Date.now()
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
			await db.insert(schema.alertDeliveries).values({
				id: crypto.randomUUID(),
				alertId,
				channel: 'in-app',
				state: 'sent',
				attempts: 1,
				createdAt: new Date(now),
				sentAt: new Date(now)
			});
			if (want.kind === 'kuota-kritis') {
				await db.insert(schema.alertDeliveries).values({
					id: crypto.randomUUID(),
					alertId,
					channel: 'push',
					state: 'pending',
					attempts: 0,
					nextAttemptAt: new Date(now),
					createdAt: new Date(now)
				});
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
