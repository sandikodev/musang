import { describe, expect, test } from 'bun:test';
import { createAuth } from '../auth';
import { createDb } from '../db';
import { migrate } from '../migrate';

process.env.BETTER_AUTH_SECRET ??= 'test-secret-test-secret-test-secret-32';
process.env.PAIRING_MASTER_SECRET ??= 'test-pairing-secret-test-pairing-32x';
process.env.BETTER_AUTH_URL ??= 'http://localhost:3000';

function freshAuth(setupToken: string | null) {
	const created = createDb(':memory:');
	migrate(created.sqlite);
	return createAuth(created.db, setupToken);
}

describe('setup pemilik single-owner (ADR 0009)', () => {
	test('tanpa SETUP_TOKEN: user pertama bisa dibuat, berikutnya ditolak', async () => {
		const auth = freshAuth(null);
		const pertama = await auth.api.signUpEmail({
			body: { name: 'Pemilik', email: 'pemilik@contoh.id', password: 'kata-sandi-panjang' },
			asResponse: true
		});
		expect(pertama.ok).toBe(true);

		const kedua = await auth.api.signUpEmail({
			body: { name: 'Penyusup', email: 'penyusup@contoh.id', password: 'kata-sandi-panjang' },
			asResponse: true
		});
		expect(kedua.ok).toBe(false);
	});

	test('dengan SETUP_TOKEN: token salah ditolak, token benar diterima', async () => {
		const auth = freshAuth('token-setup-rahasia-123');
		const salah = await auth.api.signUpEmail({
			body: { name: 'Pemilik', email: 'pemilik@contoh.id', password: 'kata-sandi-panjang' },
			headers: new Headers({ 'x-setup-token': 'salah' }),
			asResponse: true
		});
		expect(salah.ok).toBe(false);

		const benar = await auth.api.signUpEmail({
			body: { name: 'Pemilik', email: 'pemilik@contoh.id', password: 'kata-sandi-panjang' },
			headers: new Headers({ 'x-setup-token': 'token-setup-rahasia-123' }),
			asResponse: true
		});
		expect(benar.ok).toBe(true);
	});
});
