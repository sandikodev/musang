import { describe, expect, test } from 'bun:test';
import { desiredAlerts, type ProfileSnapshot, quotaState, sortByReadiness } from './quota';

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
