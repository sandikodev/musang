import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEnv, parseEnvText, writeEnvFile } from '../apps/server/scripts/buat-secret';
import { inspectDatabase } from '../apps/server/scripts/cek-db';
import { snapshotDatabase } from '../apps/server/scripts/snapshot-db';

describe('buat-secret', () => {
	test('mengisi secret yang kosong dan mempertahankan yang sudah ada', async () => {
		const existing = parseEnvText(
			'BETTER_AUTH_SECRET=secret-lama-yang-panjang-sekali-123456\nDOMAIN=lama.contoh.id\n'
		);
		const { text, filled } = await buildEnv(existing, { domain: 'musang.contoh.id' });
		const parsed = parseEnvText(text);
		expect(parsed.get('BETTER_AUTH_SECRET')).toBe('secret-lama-yang-panjang-sekali-123456');
		expect(parsed.get('DOMAIN')).toBe('musang.contoh.id');
		expect(parsed.get('BETTER_AUTH_URL')).toBe('https://musang.contoh.id');
		expect((parsed.get('SETUP_TOKEN') ?? '').length).toBeGreaterThanOrEqual(32);
		expect((parsed.get('PAIRING_MASTER_SECRET') ?? '').length).toBeGreaterThanOrEqual(32);
		expect((parsed.get('VAPID_PUBLIC_KEY') ?? '').length).toBeGreaterThanOrEqual(80);
		expect((parsed.get('VAPID_PRIVATE_KEY') ?? '').length).toBeGreaterThanOrEqual(40);
		expect(filled).not.toContain('BETTER_AUTH_SECRET');
	});

	test('menulis .env dengan izin 600', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'pantau-secret-'));
		const path = join(dir, '.env');
		const result = await writeEnvFile(path, { domain: 'musang.contoh.id' });
		expect(result.created).toBe(true);
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(readFileSync(path, 'utf8')).toContain('DOMAIN=musang.contoh.id');
		// Menjalankan ulang tidak mengganti secret yang sudah dibuat.
		const before = parseEnvText(readFileSync(path, 'utf8')).get('BETTER_AUTH_SECRET');
		await writeEnvFile(path, {});
		const after = parseEnvText(readFileSync(path, 'utf8')).get('BETTER_AUTH_SECRET');
		expect(after).toBe(before);
	});
});

describe('cek-db', () => {
	test('melaporkan integritas dan hitung profil', () => {
		const dir = mkdtempSync(join(tmpdir(), 'pantau-db-'));
		const path = join(dir, 'uji.db');
		const sqlite = new Database(path, { create: true });
		sqlite.exec('CREATE TABLE monitored_profiles (id integer PRIMARY KEY)');
		sqlite.exec('CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at integer)');
		sqlite.exec('INSERT INTO monitored_profiles DEFAULT VALUES');
		sqlite.exec('INSERT INTO monitored_profiles DEFAULT VALUES');
		sqlite.close();
		const report = inspectDatabase(path);
		expect(report.integrity).toBe('ok');
		expect(report.foreignKeyViolations).toBe(0);
		expect(report.profiles).toBe(2);
		expect(report.migrations).toBe(0);
	});

	test('snapshot VACUUM INTO menghasilkan salinan sehat dan menolak menimpa', () => {
		const dir = mkdtempSync(join(tmpdir(), 'pantau-snapshot-'));
		const source = join(dir, 'sumber.db');
		const target = join(dir, 'snapshot.db');
		const sqlite = new Database(source, { create: true });
		sqlite.exec('PRAGMA journal_mode = WAL');
		sqlite.exec('CREATE TABLE monitored_profiles (id integer PRIMARY KEY)');
		sqlite.exec('INSERT INTO monitored_profiles DEFAULT VALUES');
		sqlite.close();
		snapshotDatabase(source, target);
		expect(inspectDatabase(target).profiles).toBe(1);
		expect(() => snapshotDatabase(source, target)).toThrow();
	});
});
