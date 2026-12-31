import { type DashboardFilter, loadDashboard } from '#lib/server/application/dashboard';
import { parseHistoryDays } from '#lib/server/application/history';
import { getDb } from '#lib/server/application/runtime';
import type { PageServerLoad } from './$types';

export type Filter = DashboardFilter;

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	return loadDashboard(
		getDb(),
		locals.user,
		url.searchParams.get('saring'),
		Date.now(),
		parseHistoryDays(url.searchParams.get('riwayat'))
	);
};
