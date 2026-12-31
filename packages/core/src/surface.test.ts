import { describe, expect, test } from 'bun:test';
import type { ProfileSnapshot } from './quota';
import { summarizeSurfaceStatus } from './surface';

const now = Date.parse('2026-12-31T12:00:00Z');
const profile = (over: Partial<ProfileSnapshot>): ProfileSnapshot => ({
	profileId: 'p1',
	email: 'rahasia@contoh.id',
	label: 'inti',
	plan: 'Free',
	claimed: true,
	usedPercent: 10,
	resetAt: now + 86_400_000,
	lastSeenAt: now,
	status: 'siap',
	currentTask: null,
	...over
});

describe('summarizeSurfaceStatus', () => {
	test('tidak membocorkan email dan memilih best account segar', () => {
		const status = summarizeSurfaceStatus(
			[
				profile({ label: 'kritis', usedPercent: 99 }),
				profile({ label: 'segar', usedPercent: 20 }),
				profile({ label: 'kosong', usedPercent: null, lastSeenAt: null })
			],
			now
		);
		expect(JSON.stringify(status)).not.toContain('@');
		expect(status.bestAccount?.label).toBe('segar');
		expect(status.counts).toEqual({ total: 3, withData: 2, stale: 0, critical: 1 });
	});

	test('best null bila semua basi atau kritis', () => {
		const status = summarizeSurfaceStatus(
			[profile({ usedPercent: 5, lastSeenAt: now - 48 * 3_600_000 })],
			now
		);
		expect(status.bestAccount).toBeNull();
		expect(status.counts.stale).toBe(1);
	});
});
