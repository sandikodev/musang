import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { inspectDatabase } from './cek-db';

/**
 * Snapshot konsisten database SQLite dengan VACUUM INTO, lalu diverifikasi.
 * Aman dijalankan saat aplikasi hidup (mode WAL).
 *
 * Pakai: bun apps/server/scripts/snapshot-db.ts <sumber.db> <tujuan.db>
 */

export function snapshotDatabase(source: string, target: string): void {
	if (!existsSync(source)) throw new Error(`Database sumber tidak ada: ${source}`);
	if (existsSync(target)) throw new Error(`File tujuan sudah ada, tidak ditimpa: ${target}`);
	mkdirSync(dirname(target), { recursive: true });
	const sqlite = new Database(source, { readonly: true });
	try {
		sqlite.query('VACUUM INTO ?').run(target);
	} finally {
		sqlite.close();
	}
	const report = inspectDatabase(target);
	if (report.integrity !== 'ok') {
		throw new Error(`Snapshot tidak sehat: integrity_check=${report.integrity}`);
	}
}

if (import.meta.main) {
	const [source, target] = process.argv.slice(2);
	if (!source || !target) {
		console.error('Pakai: bun apps/server/scripts/snapshot-db.ts <sumber.db> <tujuan.db>');
		process.exit(1);
	}
	snapshotDatabase(source, target);
	const report = inspectDatabase(target);
	console.log(
		`Snapshot sehat: ${target} (profil ${report.profiles ?? '?'}, migrasi ${report.migrations ?? '?'})`
	);
}
