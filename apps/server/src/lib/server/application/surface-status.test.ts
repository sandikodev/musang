import { beforeAll, describe, expect, test } from 'bun:test';
import { createDb, type Db } from '../db';
import { migrate } from '../migrate';
import { addProfilesByEmail } from './profiles';
import { authorizeSurface, surfaceStatus } from './surface-status';

let db: Db;
beforeAll(async () => {
	const created = createDb(':memory:');
	db = created.db;
	migrate(created.sqlite);
	await addProfilesByEmail(db, ['inti@contoh.id']);
});

describe('authorizeSurface', () => {
	test('tanpa token terkonfigurasi selalu menolak', async () => {
		expect(await authorizeSurface('Bearer apa-pun', undefined)).toBe('not-configured');
		expect(await authorizeSurface(null, undefined)).toBe('not-configured');
	});
	test('token benar diterima, salah dan tanpa bearer ditolak', async () => {
		const token = 'token-permukaan-uji-yang-panjang-sekali';
		expect(await authorizeSurface(`Bearer ${token}`, token)).toBe('ok');
		expect(await authorizeSurface('Bearer salah', token)).toBe('unauthorized');
		expect(await authorizeSurface(token, token)).toBe('unauthorized');
		expect(await authorizeSurface(null, token)).toBe('unauthorized');
	});
});

describe('surfaceStatus', () => {
	test('ringkasan tanpa email penuh', async () => {
		const status = await surfaceStatus(db);
		expect(status.version).toBe(1);
		expect(status.counts.total).toBe(1);
		expect(JSON.stringify(status)).not.toContain('@contoh.id');
		expect(status.accounts[0]?.label).toBe('inti');
	});
});
