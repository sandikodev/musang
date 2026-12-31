import { inspectDatabase, snapshotDatabase } from '../src/lib/server/application/db-maintenance';

// CLI tipis: logika snapshot ada di application/db-maintenance.ts.
// Pakai: bun apps/server/scripts/snapshot-db.ts <sumber.db> <tujuan.db>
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
