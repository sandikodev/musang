import { and, eq } from 'drizzle-orm';
import * as v from 'valibot';
import type { Db } from '../db';
import * as schema from '../schema';
import { ensureMutualWatch } from './profiles';

export const SpaceExportSchema = v.object({
	schemaVersion: v.literal(1),
	exportedAt: v.string(),
	source: v.string(),
	profiles: v.array(
		v.object({
			legacyId: v.number(),
			email: v.pipe(v.string(), v.email()),
			label: v.string(),
			plan: v.nullable(v.string()),
			status: v.string(),
			claimed: v.boolean()
		})
	),
	quotaSnapshots: v.array(
		v.object({
			profileLegacyId: v.number(),
			usedPercent: v.pipe(v.number(), v.minValue(0), v.maxValue(100)),
			plan: v.nullable(v.string()),
			resetAt: v.nullable(v.string()),
			recordedAt: v.nullable(v.string()),
			source: v.string(),
			note: v.optional(v.string())
		})
	),
	watchRule: v.object({
		kind: v.literal('mutual-all'),
		thresholdPercent: v.number(),
		staleHours: v.number()
	}),
	watchLinks: v.array(
		v.object({
			watcherLegacyId: v.number(),
			watchedLegacyId: v.number(),
			enabled: v.boolean(),
			thresholdPercent: v.number(),
			staleHours: v.number()
		})
	),
	counts: v.object({
		profiles: v.number(),
		quotaSnapshots: v.number(),
		watchLinks: v.number()
	})
});

export type SpaceExport = v.InferOutput<typeof SpaceExportSchema>;

export interface ImportReport {
	dryRun: boolean;
	profilesAdded: number;
	profilesExisting: number;
	snapshotsAdded: number;
	snapshotsExisting: number;
	watchLinksInserted: number;
	watchLinksTotal: number;
}

/** Impor idempoten ekspor Fase 0: kunci alami profil adalah email. */
export async function importSpaceExport(
	db: Db,
	data: SpaceExport,
	options: { dryRun?: boolean } = {}
): Promise<ImportReport> {
	const dryRun = options.dryRun ?? false;
	const now = new Date();
	let profilesAdded = 0;
	let profilesExisting = 0;
	let snapshotsAdded = 0;
	let snapshotsExisting = 0;
	const idByLegacy = new Map<number, string>();

	for (const profile of data.profiles) {
		const email = profile.email.toLowerCase();
		const found = await db
			.select()
			.from(schema.monitoredProfiles)
			.where(eq(schema.monitoredProfiles.email, email))
			.limit(1);
		if (found[0]) {
			profilesExisting++;
			idByLegacy.set(profile.legacyId, found[0].id);
			continue;
		}
		profilesAdded++;
		const id = crypto.randomUUID();
		idByLegacy.set(profile.legacyId, id);
		if (!dryRun) {
			await db.insert(schema.monitoredProfiles).values({
				id,
				email,
				label: profile.label,
				plan: profile.plan,
				status: profile.status,
				createdAt: now,
				updatedAt: now
			});
		}
	}

	for (const snapshot of data.quotaSnapshots) {
		const profileId = idByLegacy.get(snapshot.profileLegacyId);
		if (!profileId) continue;
		const recordedAt = snapshot.recordedAt
			? new Date(snapshot.recordedAt)
			: new Date(data.exportedAt);
		const resetAt = snapshot.resetAt ? new Date(snapshot.resetAt) : null;
		const existing = dryRun
			? []
			: await db
					.select()
					.from(schema.quotaSnapshots)
					.where(
						and(
							eq(schema.quotaSnapshots.profileId, profileId),
							eq(schema.quotaSnapshots.usedPercent, snapshot.usedPercent),
							eq(schema.quotaSnapshots.source, 'import')
						)
					)
					.limit(1);
		if (existing[0]) {
			snapshotsExisting++;
			continue;
		}
		snapshotsAdded++;
		if (!dryRun) {
			await db.insert(schema.quotaSnapshots).values({
				id: crypto.randomUUID(),
				profileId,
				usedPercent: snapshot.usedPercent,
				resetAt,
				source: 'import',
				recordedAt
			});
			await db
				.update(schema.monitoredProfiles)
				.set({ lastSeenAt: recordedAt, plan: snapshot.plan, updatedAt: now })
				.where(eq(schema.monitoredProfiles.id, profileId));
		}
	}

	const watchLinksInserted = dryRun ? 0 : await ensureMutualWatch(db);
	const watchLinksTotal = dryRun
		? data.counts.watchLinks
		: (await db.select().from(schema.watchLinks)).length;

	if (!dryRun) {
		await db.insert(schema.activityEvents).values({
			id: crypto.randomUUID(),
			kind: 'import',
			message: `Impor ekspor Space v1: ${profilesAdded} profil baru, ${profilesExisting} sudah ada, ${snapshotsAdded} snapshot baru.`,
			source: 'import',
			createdAt: now
		});
	}

	return {
		dryRun,
		profilesAdded,
		profilesExisting,
		snapshotsAdded,
		snapshotsExisting,
		watchLinksInserted,
		watchLinksTotal
	};
}
