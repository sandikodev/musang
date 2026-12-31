import { listActiveAlerts } from '#lib/server/application/alerts';
import { listProfiles } from '#lib/server/application/profiles';
import { getDb } from '#lib/server/application/runtime';
import type { PageServerLoad } from './$types';

const FILTERS = ['semua', 'ada-data', 'belum-ada-data', 'terhubung'] as const;
export type Filter = (typeof FILTERS)[number];

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const user = locals.user;
	if (!user)
		return {
			profiles: [],
			alerts: [],
			filter: 'semua' as Filter,
			now: Date.now(),
			total: 0,
			counts: { semua: 0, 'ada-data': 0, 'belum-ada-data': 0, terhubung: 0 }
		};
	const raw = url.searchParams.get('saring') ?? 'semua';
	const filter: Filter = (FILTERS as readonly string[]).includes(raw) ? (raw as Filter) : 'semua';
	const now = Date.now();
	const all = await listProfiles(getDb(), user, now);
	const profiles = all.filter((profile) => {
		if (filter === 'ada-data') return profile.usedPercent !== null;
		if (filter === 'belum-ada-data') return profile.usedPercent === null;
		if (filter === 'terhubung') return profile.claimed || profile.lastSeenAt !== null;
		return true;
	});
	const visibleIds = new Set(all.map((profile) => profile.profileId));
	const alerts = (await listActiveAlerts(getDb(), [...visibleIds])).map((alert) => ({
		id: alert.id,
		kind: alert.kind,
		message: alert.message
	}));
	const counts = {
		semua: all.length,
		'ada-data': all.filter((profile) => profile.usedPercent !== null).length,
		'belum-ada-data': all.filter((profile) => profile.usedPercent === null).length,
		terhubung: all.filter((profile) => profile.claimed || profile.lastSeenAt !== null).length
	};
	return { profiles, alerts, filter, now, total: all.length, counts };
};
