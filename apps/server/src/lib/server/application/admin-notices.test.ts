import { describe, expect, test } from 'bun:test';
import { addAccountsNotice, bulkInviteNotice } from './admin-notices';

describe('admin notices', () => {
	test('undangan massal: ringkasan dan tautan sekali tampil', () => {
		const result = bulkInviteNotice(
			{
				created: [{ email: 'a@contoh.id', role: 'member', token: 'tok', expiresAt: 1 }],
				skippedExistingUser: ['b@contoh.id'],
				skippedActiveInvite: [],
				duplicates: ['a@contoh.id'],
				invalid: ['bukan-email']
			},
			(token) => `https://musang.contoh.id/undangan/${token}`
		);
		expect(result.notice).toContain('Undangan dibuat: 1 (berlaku 24 jam)');
		expect(result.notice).toContain('sudah pengguna: b@contoh.id');
		expect(result.secretOnce).toBe('a@contoh.id https://musang.contoh.id/undangan/tok');
	});

	test('tambah akun: hitungan dan invalid', () => {
		expect(addAccountsNotice({ added: ['a'], existing: [], invalid: ['x'] })).toBe(
			'Ditambahkan: 1 · sudah ada: 0 · tidak valid: x.'
		);
	});
});
