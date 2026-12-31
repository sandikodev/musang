import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Use-case pemeliharaan database: verifikasi file hasil restore/snapshot
 * tanpa mengubahnya, dan snapshot konsisten dengan VACUUM INTO.
 * Script CLI tipis: scripts/cek-db.ts dan scripts/snapshot-db.ts.
 */

export interface DbReport {
	integrity: string;
	foreignKeyViolations: number;
	profiles: number | null;
	migrations: number | null;
}

export function inspectDatabase(path: string): DbReport {
	if (!existsSync(path)) throw new Error(`File database tidak ada: ${path}`);
	const sqlite = new Database(path, { readonly: true });
	try {
		const integrityRow = sqlite.query('PRAGMA integrity_check').get() as {
			integrity_check: string;
		} | null;
		const fkRows = sqlite.query('PRAGMA foreign_key_check').all();
		const hasTable = (name: string) =>
			Boolean(
				sqlite.query("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name)
			);
		const count = (table: string) =>
			(sqlite.query(`SELECT count(*) AS value FROM ${table}`).get() as { value: number }).value;
		return {
			integrity: integrityRow?.integrity_check ?? 'tidak diketahui',
			foreignKeyViolations: fkRows.length,
			profiles: hasTable('monitored_profiles') ? count('monitored_profiles') : null,
			migrations: hasTable('schema_migrations') ? count('schema_migrations') : null
		};
	} finally {
		sqlite.close();
	}
}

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
