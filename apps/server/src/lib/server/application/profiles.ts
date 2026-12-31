import { and, desc, eq, inArray } from 'drizzle-orm';
import type { ProfileSnapshot, ProfileStatus } from '#lib/domain/quota';
import { sortByReadiness } from '#lib/domain/quota';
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
	let profiles = await db.select().from(schema.monitoredProfiles);
	if (viewer.role !== 'admin') {
		const access = await db
			.select()
			.from(schema.profileAccess)
			.where(eq(schema.profileAccess.userId, viewer.id));
		const allowed = new Set(access.map((row) => row.profileId));
		profiles = profiles.filter((profile) => allowed.has(profile.id));
	}
	if (profiles.length === 0) return [];
	const snapshots = await db
		.select()
		.from(schema.quotaSnapshots)
		.where(
			inArray(
				schema.quotaSnapshots.profileId,
				profiles.map((profile) => profile.id)
			)
		)
		.orderBy(desc(schema.quotaSnapshots.recordedAt));
	const latest = new Map<string, (typeof snapshots)[number]>();
	for (const snapshot of snapshots) {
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
	let inserted = 0;
	for (const watcher of profiles) {
		for (const watched of profiles) {
			if (watcher.id === watched.id) continue;
			const result = await db
				.insert(schema.watchLinks)
				.values({
					watcherProfileId: watcher.id,
					watchedProfileId: watched.id,
					enabled: true,
					thresholdPercent: 80,
					staleHours: 24,
					createdAt: now
				})
				.onConflictDoNothing()
				.returning({ watcher: schema.watchLinks.watcherProfileId });
			inserted += result.length;
		}
	}
	return inserted;
}

export async function countWatchLinks(db: Db): Promise<number> {
	const rows = await db.select().from(schema.watchLinks);
	return rows.length;
}

export async function findProfileByEmail(db: Db, email: string) {
	const rows = await db
		.select()
		.from(schema.monitoredProfiles)
		.where(and(eq(schema.monitoredProfiles.email, email.trim().toLowerCase())))
		.limit(1);
	return rows[0] ?? null;
}
