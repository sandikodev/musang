import { describe, expect, test } from 'bun:test';
import {
	desiredAlerts,
	type ProfileSnapshot,
	quotaState,
	resetCalendar,
	sortByReadiness
} from './quota';

const now = Date.parse('2026-12-31T00:00:00Z');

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

describe('quotaState', () => {
	test('belum ada data', () => {
		expect(quotaState(profile({}), now)).toBe('belum-ada-data');
	});
	test('aman, menipis, kritis', () => {
		expect(quotaState(profile({ usedPercent: 10, lastSeenAt: now }), now)).toBe('aman');
		expect(quotaState(profile({ usedPercent: 80, lastSeenAt: now }), now)).toBe('menipis');
		expect(quotaState(profile({ usedPercent: 99, lastSeenAt: now }), now)).toBe('kritis');
	});
	test('basi mengalahkan angka kuota', () => {
		expect(quotaState(profile({ usedPercent: 1, lastSeenAt: now - 25 * 3600_000 }), now)).toBe(
			'basi'
		);
	});
});

describe('sortByReadiness', () => {
	test('paling siap di atas, belum ada data paling bawah', () => {
		const sorted = sortByReadiness(
			[
				profile({ email: 'kosong@contoh.id' }),
				profile({ email: 'penuh@contoh.id', usedPercent: 90, lastSeenAt: now }),
				profile({ email: 'lega@contoh.id', usedPercent: 5, lastSeenAt: now })
			],
			now
		);
		expect(sorted.map((item) => item.email)).toEqual([
			'lega@contoh.id',
			'penuh@contoh.id',
			'kosong@contoh.id'
		]);
	});
});

describe('desiredAlerts', () => {
	test('kritis menghasilkan satu alert kritis', () => {
		const alerts = desiredAlerts(profile({ usedPercent: 97, lastSeenAt: now }), now);
		expect(alerts.map((alert) => alert.kind)).toEqual(['kuota-kritis']);
	});
	test('aman tidak menghasilkan alert', () => {
		expect(desiredAlerts(profile({ usedPercent: 3, lastSeenAt: now }), now)).toEqual([]);
	});
});

describe('resetCalendar', () => {
	const now = Date.parse('2026-12-31T00:00:00Z');
	const hari = 24 * 60 * 60 * 1000;
	test('hanya reset mendatang, terurut terdekat, seri urut label, basi ditandai', () => {
		const entries = resetCalendar(
			[
				profile({ profileId: 'p3', label: 'c', resetAt: now + 3 * hari }),
				profile({
					profileId: 'p1',
					label: 'a',
					resetAt: now + hari,
					usedPercent: 10,
					lastSeenAt: now - 2 * hari
				}),
				profile({ profileId: 'p2', label: 'b', resetAt: now + hari }),
				profile({ profileId: 'p4', label: 'd', resetAt: now - hari }),
				profile({ profileId: 'p5', label: 'e', resetAt: null }),
				profile({ profileId: 'p6', label: 'f', resetAt: now })
			],
			now
		);
		expect(entries.map((entry) => entry.label)).toEqual(['a', 'b', 'c']);
		expect(entries[0]?.stale).toBe(true);
		expect(entries[1]?.stale).toBe(false);
	});
	test('tanpa reset mendatang daftar kosong jujur', () => {
		expect(resetCalendar([profile({})], now)).toEqual([]);
	});
});
