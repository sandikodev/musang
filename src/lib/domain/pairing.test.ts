import { describe, expect, test } from 'bun:test';
import {
	derivePairingSecret,
	formatPairingToken,
	parsePairingToken,
	signCheckin,
	timestampFresh,
	verifyCheckinSignature
} from './pairing';

describe('pairing token', () => {
	test('secret turunan deterministik dan token bisa diurai', async () => {
		const secret = await derivePairingSecret('master', 'token-1');
		expect(secret).toMatch(/^[0-9a-f]{64}$/);
		expect(await derivePairingSecret('master', 'token-1')).toBe(secret);
		expect(await derivePairingSecret('master', 'token-2')).not.toBe(secret);
		expect(parsePairingToken(formatPairingToken('token-1', secret))).toEqual({
			tokenId: 'token-1',
			secret
		});
		expect(parsePairingToken('bukan-token')).toBeNull();
	});

	test('tanda tangan valid diterima, yang diubah ditolak', async () => {
		const secret = await derivePairingSecret('master', 'token-1');
		const input = {
			timestamp: '1798677600000',
			nonce: 'nonce-1',
			idempotencyKey: 'idem-1',
			rawBody: '{"version":1,"usedPercent":42}'
		};
		const signature = await signCheckin(secret, input);
		expect(await verifyCheckinSignature(secret, input, signature)).toBe(true);
		expect(
			await verifyCheckinSignature(
				secret,
				{ ...input, rawBody: '{"version":1,"usedPercent":1}' },
				signature
			)
		).toBe(false);
		expect(await verifyCheckinSignature('secret-lain', input, signature)).toBe(false);
	});

	test('timestamp basi ditolak', () => {
		expect(timestampFresh('1000000', 1000000)).toBe(true);
		expect(timestampFresh('1000000', 1000000 + 6 * 60 * 1000)).toBe(false);
		expect(timestampFresh('bukan-angka', 1000000)).toBe(false);
	});
});
