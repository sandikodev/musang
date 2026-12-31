import { createInvite } from '../src/lib/server/application/invites-tokens';
import { getDb, getSqlite } from '../src/lib/server/db';
import { env } from '../src/lib/server/env';
import { migrate } from '../src/lib/server/migrate';

const email = process.argv[2];
const role = process.argv[3] ?? 'member';
if (!email) {
	console.error(
		'Pakai: bun apps/server/scripts/buat-undangan.ts email@contoh.id [admin|member|viewer]'
	);
	process.exit(1);
}
migrate(getSqlite());
const token = await createInvite(getDb(), email, role, null);
console.log(`Undangan berlaku 24 jam untuk ${email} (${role}):`);
console.log(`${env().BETTER_AUTH_URL}/undangan/${token}`);
