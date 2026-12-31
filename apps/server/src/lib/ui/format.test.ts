import { describe, expect, test } from 'bun:test';
import type { ProfileSnapshot } from '@musang/core/quota';
import {
	channelLabel,
	dataAge,
	formatPercent,
	formatTimestamp,
	outboxStateLabel,
	readinessReason,
	relativeReset,
	remainingPercent,
	staleBadgeLabel,
	staleNotice
} from './format';

const now = Date.parse('2026-12-31T00:00:00Z');
const MENIT = 60_000;
const JAM = 60 * MENIT;
const HARI = 24 * JAM;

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

describe('remainingPercent', () => {
	test('sisa adalah 100 dikurangi terpakai', () => {
		expect(remainingPercent(28)).toBe(72);
		expect(remainingPercent(0)).toBe(100);
		expect(remainingPercent(100)).toBe(0);
	});
	test('dijepit ke 0–100 untuk nilai di luar rentang', () => {
		expect(remainingPercent(120)).toBe(0);
		expect(remainingPercent(-5)).toBe(100);
	});
});

describe('formatPercent', () => {
	test('locale id-ID, maksimal satu desimal', () => {
		expect(formatPercent(72)).toBe('72');
		expect(formatPercent(72.5)).toBe('72,5');
		expect(formatPercent(72.54)).toBe('72,5');
	});
});

describe('relativeReset', () => {
	test('reset di masa depan', () => {
		expect(relativeReset(now + 45 * MENIT, now)).toBe('dalam 45 menit');
		expect(relativeReset(now + 2 * JAM + 15 * MENIT, now)).toBe('dalam 2 jam 15 menit');
		expect(relativeReset(now + 3 * HARI, now)).toBe('dalam 3 hari');
		expect(relativeReset(now + 2 * HARI + 5 * JAM, now)).toBe('dalam 2 hari 5 jam');
	});
	test('reset yang sudah lewat dan yang tepat sekarang', () => {
		expect(relativeReset(now - 5 * MENIT, now)).toBe('sudah lewat 5 menit');
		expect(relativeReset(now + 30_000, now)).toBe('sekarang');
	});
});

describe('dataAge', () => {
	test('umur data dari lastSeenAt', () => {
		expect(dataAge(now - 10_000, now)).toBe('baru saja');
		expect(dataAge(now - 5 * MENIT, now)).toBe('5 menit lalu');
		expect(dataAge(now - 2 * JAM, now)).toBe('2 jam lalu');
		expect(dataAge(now - 3 * HARI, now)).toBe('3 hari lalu');
	});
	test('lastSeenAt di masa depan (selisih jam) tidak jadi negatif', () => {
		expect(dataAge(now + 5 * MENIT, now)).toBe('baru saja');
	});
});

describe('formatTimestamp', () => {
	test('epoch ms dan string ISO jadi teks id-ID dengan zona WIB', () => {
		// 2026-12-31T00:00:00Z = 07.00 WIB di hari yang sama.
		expect(formatTimestamp(now)).toContain('31 Des 2026');
		expect(formatTimestamp(now)).toContain('07.00');
		expect(formatTimestamp(now)).toContain('WIB');
		expect(formatTimestamp('2026-12-31T00:00:00.000Z')).toBe(formatTimestamp(now));
	});
	test('null/kosong berarti belum pernah, string rusak ditampilkan apa adanya', () => {
		expect(formatTimestamp(null)).toBe('belum pernah');
		expect(formatTimestamp('')).toBe('belum pernah');
		expect(formatTimestamp('bukan-tanggal')).toBe('bukan-tanggal');
	});
});

describe('label outbox dan kanal', () => {
	test('state dikenal diterjemahkan, tak dikenal apa adanya', () => {
		expect(outboxStateLabel('pending')).toBe('menunggu kirim');
		expect(outboxStateLabel('sent')).toBe('terkirim');
		expect(outboxStateLabel('failed')).toBe('gagal kirim');
		expect(outboxStateLabel('aneh')).toBe('aneh');
		expect(channelLabel('push')).toBe('Push');
		expect(channelLabel('telegram')).toBe('Telegram');
	});
});

describe('readinessReason', () => {
	test('alasan dari sisa, kesegaran, dan reset nyata', () => {
		const alasan = readinessReason(
			profile({ usedPercent: 28, lastSeenAt: now - 5 * MENIT, resetAt: now + 2 * JAM }),
			now
		);
		expect(alasan).toBe('sisa 72% · data 5 menit lalu · reset dalam 2 jam');
	});
	test('tanpa data kuota tidak ada klaim paling siap', () => {
		expect(readinessReason(profile({}), now)).toBeNull();
		expect(readinessReason(profile({ usedPercent: 10 }), now)).toBeNull();
	});
	test('data basi tidak diklaim paling siap', () => {
		expect(
			readinessReason(
				profile({ usedPercent: 10, lastSeenAt: now - 2 * HARI, resetAt: now + JAM }),
				now
			)
		).toBeNull();
	});
});

describe('stale badge eksplisit', () => {
	test('basi menyebut kata basi + umur data; segar/belum ada data null', () => {
		const basi = profile({ usedPercent: 10, lastSeenAt: now - 3 * HARI });
		expect(staleBadgeLabel(basi, now)).toBe('Data basi · 3 hari lalu');
		expect(staleNotice(basi, now)).toContain('lebih dari 24 jam');
		expect(
			staleBadgeLabel(profile({ usedPercent: 10, lastSeenAt: now - 5 * MENIT }), now)
		).toBeNull();
		expect(staleBadgeLabel(profile({}), now)).toBeNull();
		expect(staleNotice(profile({}), now)).toBeNull();
	});
});
