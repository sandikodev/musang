import type { ProfileSnapshot, ProfileStatus } from '@musang/core/quota';
import { sortByReadiness } from '@musang/core/quota';
import { and, count, desc, eq, inArray, max } from 'drizzle-orm';
import type { Db } from '../db';
import * as schema from '../schema';

export interface Viewer {
	id: string;
	role: string;
}

/** Profil yang boleh dilihat viewer: admin semua, member hanya yang diberi akses. */
export async function listProfiles(
	db: Db,
	viewer: Viewer,
	now = Date.now()
): Promise<ProfileSnapshot[]> {
	const profiles =
		viewer.role === 'admin'
			? await db.select().from(schema.monitoredProfiles)
			: (
					await db
						.select({ profile: schema.monitoredProfiles })
						.from(schema.monitoredProfiles)
						.innerJoin(
							schema.profileAccess,
							and(
								eq(schema.profileAccess.profileId, schema.monitoredProfiles.id),
								eq(schema.profileAccess.userId, viewer.id)
							)
						)
				).map((row) => row.profile);
	if (profiles.length === 0) return [];

	// Snapshot terbaru per profil dihitung di SQL (MAX recorded_at per grup,
	// memakai index snapshots_profile_recorded) — riwayat lama tidak pernah
	// dimuat ke memori, berapa pun panjangnya.
	const profileIds = profiles.map((profile) => profile.id);
	const latestPerProfile = db
		.select({
			profileId: schema.quotaSnapshots.profileId,
			maxRecordedAt: max(schema.quotaSnapshots.recordedAt).as('max_recorded_at')
		})
		.from(schema.quotaSnapshots)
		.where(inArray(schema.quotaSnapshots.profileId, profileIds))
		.groupBy(schema.quotaSnapshots.profileId)
		.as('latest_per_profile');
	const snapshotRows = await db
		.select({ snapshot: schema.quotaSnapshots })
		.from(schema.quotaSnapshots)
		.innerJoin(
			latestPerProfile,
			and(
				eq(schema.quotaSnapshots.profileId, latestPerProfile.profileId),
				eq(schema.quotaSnapshots.recordedAt, latestPerProfile.maxRecordedAt)
			)
		)
		.orderBy(desc(schema.quotaSnapshots.recordedAt), desc(schema.quotaSnapshots.id));
	const latest = new Map<string, (typeof snapshotRows)[number]['snapshot']>();
	for (const { snapshot } of snapshotRows) {
		if (!latest.has(snapshot.profileId)) latest.set(snapshot.profileId, snapshot);
	}
	const mapped: ProfileSnapshot[] = profiles.map((profile) => {
		const snapshot = latest.get(profile.id);
		return {
			profileId: profile.id,
			email: profile.email,
			label: profile.label,
			plan: profile.plan,
			claimed: profile.claimedUserId !== null,
			usedPercent: snapshot?.usedPercent ?? null,
			additionalUsedPercent: snapshot?.additionalUsedPercent ?? null,
			resetAt: snapshot?.resetAt?.getTime() ?? null,
			lastSeenAt: profile.lastSeenAt?.getTime() ?? snapshot?.recordedAt.getTime() ?? null,
			status: (profile.status as ProfileStatus) ?? 'siap',
			currentTask: profile.currentTask
		};
	});
	return sortByReadiness(mapped, now);
}

export async function addProfilesByEmail(
	db: Db,
	emails: string[]
): Promise<{ added: string[]; existing: string[] }> {
	const added: string[] = [];
	const existing: string[] = [];
	const now = new Date();
	for (const raw of emails) {
		const email = raw.trim().toLowerCase();
		if (!email) continue;
		const found = await db
			.select()
			.from(schema.monitoredProfiles)
			.where(eq(schema.monitoredProfiles.email, email))
			.limit(1);
		if (found[0]) {
			existing.push(email);
			continue;
		}
		await db.insert(schema.monitoredProfiles).values({
			id: crypto.randomUUID(),
			email,
			label: email.split('@')[0] ?? email,
			status: 'siap',
			createdAt: now,
			updatedAt: now
		});
		added.push(email);
	}
	if (added.length > 0) await ensureMutualWatch(db);
	return { added, existing };
}

/** Semua profil saling pantau: tautan berarah untuk setiap pasangan berbeda. */
export async function ensureMutualWatch(db: Db): Promise<number> {
	const profiles = await db
		.select({ id: schema.monitoredProfiles.id })
		.from(schema.monitoredProfiles);
	const now = new Date();
	const pairs = profiles.flatMap((watcher) =>
		profiles
			.filter((watched) => watched.id !== watcher.id)
			.map((watched) => ({
				watcherProfileId: watcher.id,
				watchedProfileId: watched.id,
				enabled: true,
				thresholdPercent: 80,
				staleHours: 24,
				createdAt: now
			}))
	);
	let inserted = 0;
	// Satu statement batch per potongan (bukan O(n^2) insert sekuensial);
	// potongan menjaga jumlah variabel bind di bawah batas SQLite.
	for (let start = 0; start < pairs.length; start += 500) {
		const rows = await db
			.insert(schema.watchLinks)
			.values(pairs.slice(start, start + 500))
			.onConflictDoNothing()
			.returning({ watcher: schema.watchLinks.watcherProfileId });
		inserted += rows.length;
	}
	return inserted;
}

export async function countWatchLinks(db: Db): Promise<number> {
	const rows = await db.select({ value: count() }).from(schema.watchLinks);
	return rows[0]?.value ?? 0;
}

export async function findProfileByEmail(db: Db, email: string) {
	const rows = await db
		.select()
		.from(schema.monitoredProfiles)
		.where(and(eq(schema.monitoredProfiles.email, email.trim().toLowerCase())))
		.limit(1);
	return rows[0] ?? null;
}
