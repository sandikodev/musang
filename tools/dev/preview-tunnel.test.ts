import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnvText } from '../../apps/server/src/lib/server/application/env-file';
import {
	assertPreviewEnvFile,
	isValidHostname,
	parsePreviewArgs,
	parseTryCloudflareUrl,
	updateEnvValues
} from './preview-tunnel';

describe('preview-tunnel', () => {
	test('mengambil URL trycloudflare dari output cloudflared', () => {
		const output = [
			'2026-12-31T01:00:00Z INF Requesting new quick Tunnel on trycloudflare.com...',
			'2026-12-31T01:00:01Z INF |  https://contoh-acak-1234.trycloudflare.com  |',
			'2026-12-31T01:00:02Z INF Registered tunnel connection'
		].join('\n');
		expect(parseTryCloudflareUrl(output)).toBe('https://contoh-acak-1234.trycloudflare.com');
		expect(parseTryCloudflareUrl('belum ada url')).toBeNull();
		expect(parseTryCloudflareUrl('https://trycloudflare.com')).toBeNull();
		// URL API di pesan error bukan URL tunnel.
		expect(
			parseTryCloudflareUrl('failed to request https://api.trycloudflare.com/tunnel')
		).toBeNull();
		expect(
			parseTryCloudflareUrl(
				'https://api.trycloudflare.com/tunnel lalu https://acak-kata.trycloudflare.com'
			)
		).toBe('https://acak-kata.trycloudflare.com');
	});

	test('menolak hostname tidak valid', () => {
		expect(isValidHostname('musang.contoh.id')).toBe(true);
		expect(isValidHostname('https://musang.contoh.id')).toBe(false);
		expect(isValidHostname('musang.contoh.id:3000')).toBe(false);
		expect(isValidHostname('musang.contoh.id/path')).toBe(false);
		expect(isValidHostname('-musang.contoh.id')).toBe(false);
		expect(isValidHostname('localhost')).toBe(false);
		expect(() => parsePreviewArgs(['--hostname', 'https://musang.contoh.id'])).toThrow();
		expect(parsePreviewArgs(['--hostname', 'Musang.Contoh.ID']).hostname).toBe('musang.contoh.id');
	});

	test('env preview tidak boleh menimpa .env produksi', () => {
		expect(() => assertPreviewEnvFile('.env')).toThrow();
		expect(() => assertPreviewEnvFile('/srv/app/.env')).toThrow();
		expect(() => assertPreviewEnvFile('.env.production')).toThrow();
		expect(() => assertPreviewEnvFile('.env.preview')).not.toThrow();
		expect(() => parsePreviewArgs(['--env-file', '.env'])).toThrow();
	});

	test('memperbarui env preview tanpa mengubah secret dan tetap izin 600', () => {
		const dir = mkdtempSync(join(tmpdir(), 'pantau-preview-'));
		const path = join(dir, '.env.preview');
		writeFileSync(
			path,
			'# komentar\nBETTER_AUTH_SECRET=rahasia-preview-yang-panjang-123456\nPORT=3000\n',
			{ mode: 0o600 }
		);
		updateEnvValues(path, {
			PORT: '4173',
			BETTER_AUTH_URL: 'https://contoh.trycloudflare.com'
		});
		const parsed = parseEnvText(readFileSync(path, 'utf8'));
		expect(parsed.get('BETTER_AUTH_SECRET')).toBe('rahasia-preview-yang-panjang-123456');
		expect(parsed.get('PORT')).toBe('4173');
		expect(parsed.get('BETTER_AUTH_URL')).toBe('https://contoh.trycloudflare.com');
		expect(statSync(path).mode & 0o777).toBe(0o600);
	});

	test('argumen bawaan dan validasi port', () => {
		const bawaan = parsePreviewArgs([]);
		expect(bawaan.port).toBe(4173);
		expect(bawaan.envFile).toBe('.env.preview');
		expect(bawaan.tanpaTunnel).toBe(false);
		expect(() => parsePreviewArgs(['--port', '80'])).toThrow();
		expect(() => parsePreviewArgs(['--port', 'bukan-angka'])).toThrow();
		expect(parsePreviewArgs(['--tanpa-tunnel']).tanpaTunnel).toBe(true);
		expect(parsePreviewArgs(['ekspor.json']).ekspor).toBe('ekspor.json');
	});
});
