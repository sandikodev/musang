import type { PaceEstimate, QuotaHistoryPoint } from '@musang/core/history';
import { paceEstimate } from '@musang/core/history';
import { and, asc, gte, inArray } from 'drizzle-orm';
import type { Db } from '../db';
import * as schema from '../schema';

export const HISTORY_DAYS = [7, 30] as const;
export type HistoryDays = (typeof HISTORY_DAYS)[number];

export function parseHistoryDays(raw: string | null | undefined): HistoryDays {
	return raw === '30' ? 30 : 7;
}

export interface ProfileHistory {
	points: QuotaHistoryPoint[];
	pace: PaceEstimate;
}

/**
 * Riwayat snapshot nyata per profil dalam jendela hari, plus prediksi pace.
 * Profil tanpa snapshot mendapat titik kosong dan pace data-kurang:
 * dashboard menampilkan state kosong jujur, bukan garis karangan.
 */
export async function loadHistories(
	db: Db,
	profiles: { profileId: string; resetAt: number | null }[],
	days: HistoryDays,
	now = Date.now()
): Promise<Record<string, ProfileHistory>> {
	const result: Record<string, ProfileHistory> = {};
	for (const profile of profiles) {
		result[profile.profileId] = {
			points: [],
			pace: paceEstimate([], profile.resetAt, now)
		};
	}
	if (profiles.length === 0) return result;
	const since = new Date(now - days * 24 * 60 * 60 * 1000);
	const rows = await db
		.select({
			profileId: schema.quotaSnapshots.profileId,
			usedPercent: schema.quotaSnapshots.usedPercent,
			additionalUsedPercent: schema.quotaSnapshots.additionalUsedPercent,
			recordedAt: schema.quotaSnapshots.recordedAt
		})
		.from(schema.quotaSnapshots)
		.where(
			and(
				inArray(
					schema.quotaSnapshots.profileId,
					profiles.map((profile) => profile.profileId)
				),
				gte(schema.quotaSnapshots.recordedAt, since)
			)
		)
		.orderBy(asc(schema.quotaSnapshots.recordedAt))
		.limit(5000);
	for (const row of rows) {
		result[row.profileId]?.points.push({
			recordedAt: row.recordedAt.getTime(),
			usedPercent: row.usedPercent,
			additionalUsedPercent: row.additionalUsedPercent
		});
	}
	for (const profile of profiles) {
		const entry = result[profile.profileId];
		if (entry) entry.pace = paceEstimate(entry.points, profile.resetAt, now);
	}
	return result;
}
