import * as v from 'valibot';
import { importSpaceExport, SpaceExportSchema } from '../src/lib/server/application/import-space';
import { getDb, getSqlite } from '../src/lib/server/db';
import { migrate } from '../src/lib/server/migrate';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const file = args.find((arg) => !arg.startsWith('--'));
if (!file) {
	console.error(
		'Pakai: bun apps/server/scripts/import-space.ts <ekspor-space-v1.json> [--dry-run]'
	);
	process.exit(1);
}
migrate(getSqlite());
const data = v.parse(SpaceExportSchema, JSON.parse(await Bun.file(file).text()));
const report = await importSpaceExport(getDb(), data, { dryRun });
console.log(JSON.stringify(report, null, 2));
