import { describe, expect, test } from 'bun:test';
import { historyToCsv } from './export-history';

describe('historyToCsv', () => {
	test('header, baris, dan escaping koma/kutip', () => {
		const csv = historyToCsv([
			{
				label: 'akun "a", b',
				recordedAt: '2026-12-31T00:00:00.000Z',
				usedPercent: 42,
				additionalUsedPercent: null,
				resetAt: null,
				source: 'webhook'
			}
		]);
		expect(csv).toBe(
			'label,recorded_at,used_percent,additional_used_percent,reset_at,source\n' +
				'"akun ""a"", b",2026-12-31T00:00:00.000Z,42,,,webhook\n'
		);
	});

	test('kosong hanya header', () => {
		expect(historyToCsv([])).toContain('label,recorded_at');
	});
});
