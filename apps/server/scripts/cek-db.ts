import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';

/**
 * Verifikasi file database hasil restore/snapshot tanpa mengubahnya:
 * integrity_check, foreign_key_check, dan hitung profil terpantau.
 *
 * Pakai: bun apps/server/scripts/cek-db.ts <path.db> [--harap-profil 24]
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

if (import.meta.main) {
	const args = process.argv.slice(2);
	const path = args.find((arg) => !arg.startsWith('--'));
	const harapIndex = args.indexOf('--harap-profil');
	const harapProfil = harapIndex >= 0 ? Number(args[harapIndex + 1]) : null;
	if (!path) {
		console.error('Pakai: bun apps/server/scripts/cek-db.ts <path.db> [--harap-profil 24]');
		process.exit(1);
	}
	const report = inspectDatabase(path);
	console.log(`integrity_check: ${report.integrity}`);
	console.log(`foreign_key_check: ${report.foreignKeyViolations} pelanggaran`);
	console.log(`profil terpantau: ${report.profiles ?? 'tabel belum ada'}`);
	console.log(`migrasi tercatat: ${report.migrations ?? 'tabel belum ada'}`);
	if (report.integrity !== 'ok' || report.foreignKeyViolations > 0) process.exit(1);
	if (harapProfil !== null && report.profiles !== harapProfil) {
		console.error(`Profil diharapkan ${harapProfil}, ditemukan ${report.profiles}.`);
		process.exit(1);
	}
	console.log('Database sehat.');
}
