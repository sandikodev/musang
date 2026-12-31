import { type ProfileSnapshot, quotaState, resetCalendar } from '@musang/core/quota';
import type { Db } from '../db';
import { listActiveAlerts } from './alerts';
import { listPersonas } from './bridge';
import { type HistoryDays, loadHistories } from './history';
import { listProfiles, type Viewer } from './profiles';

/**
 * Use-case dashboard: saringan, hitungan, dan alert terlihat dihitung di
 * lapisan application; route hanya meneruskan query string dan locals.
 */
export const DASHBOARD_FILTERS = ['semua', 'ada-data', 'belum-ada-data', 'terhubung'] as const;
export type DashboardFilter = (typeof DASHBOARD_FILTERS)[number];

export interface DashboardAlert {
	id: string;
	kind: string;
	message: string;
}

export function parseDashboardFilter(raw: string | null | undefined): DashboardFilter {
	return (DASHBOARD_FILTERS as readonly string[]).includes(raw ?? '')
		? (raw as DashboardFilter)
		: 'semua';
}

export function dashboardView(
	all: ProfileSnapshot[],
	alerts: DashboardAlert[],
	filter: DashboardFilter,
	now: number
) {
	const profiles = all.filter((profile) => {
		if (filter === 'ada-data') return profile.usedPercent !== null;
		if (filter === 'belum-ada-data') return profile.usedPercent === null;
		if (filter === 'terhubung') return profile.claimed || profile.lastSeenAt !== null;
		return true;
	});
	const counts = {
		semua: all.length,
		'ada-data': all.filter((profile) => profile.usedPercent !== null).length,
		'belum-ada-data': all.filter((profile) => profile.usedPercent === null).length,
		terhubung: all.filter((profile) => profile.claimed || profile.lastSeenAt !== null).length
	};
	// Kalender reset dari SEMUA profil terlihat (bukan hasil saringan).
	const resets = resetCalendar(all, now);
	const staleCount = all.filter((profile) => quotaState(profile, now) === 'basi').length;
	return { profiles, alerts, filter, now, total: all.length, counts, resets, staleCount };
}

export async function loadDashboard(
	db: Db,
	viewer: Viewer | null,
	rawFilter: string | null,
	now = Date.now(),
	historyDays: HistoryDays = 7
) {
	const filter = parseDashboardFilter(rawFilter);
	if (!viewer)
		return { ...dashboardView([], [], 'semua', now), personas: {}, histories: {}, historyDays };
	const all = await listProfiles(db, viewer, now);
	const visibleIds = all.map((profile) => profile.profileId);
	const alerts = (await listActiveAlerts(db, visibleIds)).map((alert) => ({
		id: alert.id,
		kind: alert.kind,
		message: alert.message
	}));
	const visible = new Set(visibleIds);
	const personas = Object.fromEntries(
		(await listPersonas(db, now))
			.filter((persona) => visible.has(persona.profileId) && persona.registered)
			.map((persona) => [
				persona.profileId,
				{ name: persona.name, role: persona.role, presence: persona.presence }
			])
	);
	const histories = await loadHistories(db, all, historyDays, now);
	return { ...dashboardView(all, alerts, filter, now), personas, histories, historyDays };
}
