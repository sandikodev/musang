import * as v from 'valibot';
import { importSpaceExport, SpaceExportSchema } from '../src/lib/server/application/import-space';
import { openMigratedDb } from '../src/lib/server/application/runtime';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const file = args.find((arg) => !arg.startsWith('--'));
if (!file) {
	console.error(
		'Pakai: bun apps/server/scripts/import-space.ts <ekspor-space-v1.json> [--dry-run]'
	);
	process.exit(1);
}
const data = v.parse(SpaceExportSchema, JSON.parse(await Bun.file(file).text()));
const report = await importSpaceExport(openMigratedDb(), data, { dryRun });
console.log(JSON.stringify(report, null, 2));
