import { describe, expect, test } from 'bun:test';
import type { ProfileSnapshot } from '@musang/core/quota';
import { dashboardView, parseDashboardFilter } from './dashboard';

function profile(partial: Partial<ProfileSnapshot>): ProfileSnapshot {
	return {
		profileId: 'p1',
		email: 'a@contoh.id',
		label: 'a',
		plan: null,
		claimed: false,
		usedPercent: null,
		resetAt: null,
		lastSeenAt: null,
		status: 'siap',
		currentTask: null,
		...partial
	};
}

describe('dashboardView', () => {
	const all = [
		profile({ profileId: 'p1', usedPercent: 10, claimed: true }),
		profile({ profileId: 'p2', usedPercent: null, lastSeenAt: 123 }),
		profile({ profileId: 'p3', usedPercent: 90 })
	];

	test('saringan dan hitungan sama seperti route lama', () => {
		expect(dashboardView(all, [], 'semua', 1).profiles).toHaveLength(3);
		expect(dashboardView(all, [], 'ada-data', 1).profiles.map((p) => p.profileId)).toEqual([
			'p1',
			'p3'
		]);
		expect(dashboardView(all, [], 'belum-ada-data', 1).profiles.map((p) => p.profileId)).toEqual([
			'p2'
		]);
		expect(dashboardView(all, [], 'terhubung', 1).profiles.map((p) => p.profileId)).toEqual([
			'p1',
			'p2'
		]);
		expect(dashboardView(all, [], 'semua', 1).counts).toEqual({
			semua: 3,
			'ada-data': 2,
			'belum-ada-data': 1,
			terhubung: 2
		});
	});

	test('filter tidak dikenal jatuh ke semua', () => {
		expect(parseDashboardFilter('ngawur')).toBe('semua');
		expect(parseDashboardFilter(null)).toBe('semua');
		expect(parseDashboardFilter('ada-data')).toBe('ada-data');
	});
});

describe('dashboardView kalender reset + basi', () => {
	test('resets mendatang terurut dari semua profil, staleCount dihitung', () => {
		const now = Date.parse('2026-12-31T00:00:00Z');
		const hari = 24 * 60 * 60 * 1000;
		const view = dashboardView(
			[
				profile({
					profileId: 'p1',
					label: 'a',
					resetAt: now + 2 * hari,
					usedPercent: 10,
					lastSeenAt: now - 2 * hari
				}),
				profile({
					profileId: 'p2',
					label: 'b',
					resetAt: now + hari,
					usedPercent: 10,
					lastSeenAt: now
				}),
				profile({ profileId: 'p3', label: 'c', resetAt: now - hari })
			],
			[],
			'ada-data',
			now
		);
		expect(view.resets.map((entry) => entry.label)).toEqual(['b', 'a']);
		expect(view.resets[1]?.stale).toBe(true);
		expect(view.staleCount).toBe(1);
	});
});
