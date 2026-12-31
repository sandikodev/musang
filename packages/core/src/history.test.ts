import { describe, expect, test } from 'bun:test';
import { historyWindow, paceEstimate, type QuotaHistoryPoint } from './history';

const HOUR = 3600_000;
const now = Date.parse('2026-12-31T12:00:00Z');
const point = (hoursAgo: number, usedPercent: number): QuotaHistoryPoint => ({
	recordedAt: now - hoursAgo * HOUR,
	usedPercent,
	additionalUsedPercent: null
});

describe('paceEstimate', () => {
	test('data kurang: kosong, satu titik, dan rentang terlalu pendek', () => {
		expect(paceEstimate([], now + HOUR, now).status).toBe('data-kurang');
		expect(paceEstimate([point(0, 50)], now + HOUR, now).status).toBe('data-kurang');
		expect(paceEstimate([point(0.5, 40), point(0, 50)], now + HOUR, now).status).toBe(
			'data-kurang'
		);
	});

	test('habis sebelum reset terdeteksi dari laju naik', () => {
		// Naik 10%/jam, sekarang 80%, reset 10 jam lagi -> habis ~2 jam lagi.
		const estimate = paceEstimate([point(2, 60), point(1, 70), point(0, 80)], now + 10 * HOUR, now);
		expect(estimate.status).toBe('habis-sebelum-reset');
		expect(estimate.ratePerHour).toBeCloseTo(10, 5);
		expect(estimate.exhaustAt).not.toBeNull();
		expect(estimate.projectedUsedAtReset).toBe(100);
	});

	test('aman bila laju lambat atau menurun', () => {
		const slow = paceEstimate([point(10, 10), point(0, 20)], now + 24 * HOUR, now);
		expect(slow.status).toBe('aman');
		const flat = paceEstimate([point(5, 30), point(0, 30)], now + 24 * HOUR, now);
		expect(flat.status).toBe('aman');
		expect(flat.ratePerHour).toBe(0);
	});

	test('segmen sebelum reset tidak ikut dihitung', () => {
		// Turun 90 -> 5 adalah reset; sesudahnya naik pelan 5 -> 7 dalam 2 jam.
		const estimate = paceEstimate(
			[point(30, 90), point(2, 5), point(0, 7)],
			now + 50 * HOUR,
			now
		);
		expect(estimate.pointsUsed).toBe(2);
		expect(estimate.status).toBe('aman');
	});

	test('sudah habis', () => {
		expect(paceEstimate([point(1, 90), point(0, 100)], now + HOUR, now).status).toBe(
			'sudah-habis'
		);
	});
});

describe('historyWindow', () => {
	test('menyaring jendela hari dan mengurutkan', () => {
		const points = [point(0, 3), point(24 * 10, 1), point(24, 2)];
		expect(historyWindow(points, 7, now).map((p) => p.usedPercent)).toEqual([2, 3]);
		expect(historyWindow(points, 30, now)).toHaveLength(3);
	});
});
