import { describe, expect, test } from 'bun:test';
import { normalizeInstanceUrl } from '../native-shell/instance-url.js';

describe('normalizeInstanceUrl (shell native)', () => {
	test('menambahkan https:// dan membuang slash akhir', () => {
		expect(normalizeInstanceUrl('musang.contoh.id/')).toEqual({
			url: 'https://musang.contoh.id',
			host: 'musang.contoh.id',
			insecure: false
		});
	});

	test('mempertahankan port dan subpath reverse proxy, membuang query', () => {
		expect(normalizeInstanceUrl('https://contoh.id:8443/musang/?x=1#y').url).toBe(
			'https://contoh.id:8443/musang'
		);
	});

	test('menandai HTTP non-localhost sebagai tidak aman', () => {
		expect(normalizeInstanceUrl('http://192.168.1.10:3000').insecure).toBe(true);
		expect(normalizeInstanceUrl('http://localhost:3000').insecure).toBe(false);
	});

	test('menolak skema berbahaya dan kredensial di URL', () => {
		expect(() => normalizeInstanceUrl('javascript:alert(1)')).toThrow();
		expect(() => normalizeInstanceUrl('https://user:rahasia@musang.contoh.id')).toThrow();
		expect(() => normalizeInstanceUrl('')).toThrow();
		expect(() => normalizeInstanceUrl('https://musang contoh.id')).toThrow();
	});
});
