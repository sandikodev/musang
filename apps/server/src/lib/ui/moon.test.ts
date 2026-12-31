import { describe, expect, test } from 'bun:test';
import { moonPhase, ringGeometry } from './moon';

describe('ringGeometry', () => {
	test('sisa 100% cincin penuh, 0% kosong, 50% separuh', () => {
		const penuh = ringGeometry(100, 52);
		expect(penuh).not.toBeNull();
		expect(penuh?.dashOffset).toBeCloseTo(0, 5);
		expect(ringGeometry(0, 52)?.dashOffset).toBeCloseTo(penuh?.circumference ?? -1, 5);
		expect(ringGeometry(50, 52)?.dashOffset).toBeCloseTo((penuh?.circumference ?? -1) / 2, 5);
	});

	test('nilai di luar rentang dijepit, tanpa data tidak ada cincin', () => {
		expect(ringGeometry(140, 52)?.fraction).toBe(1);
		expect(ringGeometry(-10, 52)?.fraction).toBe(0);
		expect(ringGeometry(null, 52)).toBeNull();
		expect(ringGeometry(Number.NaN, 52)).toBeNull();
	});
});

describe('moonPhase', () => {
	test('fase dari sisa kuota nyata', () => {
		expect(moonPhase(100)).toBe('penuh');
		expect(moonPhase(90)).toBe('penuh');
		expect(moonPhase(89)).toBe('hampir-penuh');
		expect(moonPhase(60)).toBe('hampir-penuh');
		expect(moonPhase(59)).toBe('separuh');
		expect(moonPhase(35)).toBe('separuh');
		expect(moonPhase(34)).toBe('sabit');
		expect(moonPhase(1)).toBe('sabit');
		expect(moonPhase(0)).toBe('habis');
		expect(moonPhase(null)).toBeNull();
	});
});
