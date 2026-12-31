import { inspectDatabase } from '../src/lib/server/application/db-maintenance';

// CLI tipis: logika verifikasi ada di application/db-maintenance.ts.
// Pakai: bun apps/server/scripts/cek-db.ts <path.db> [--harap-profil 24]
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
