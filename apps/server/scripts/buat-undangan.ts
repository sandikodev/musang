import { createInvite } from '../src/lib/server/application/invites-tokens';
import { openMigratedDb, publicBaseUrl } from '../src/lib/server/application/runtime';

const email = process.argv[2];
const role = process.argv[3] ?? 'member';
if (!email) {
	console.error(
		'Pakai: bun apps/server/scripts/buat-undangan.ts email@contoh.id [admin|member|viewer]'
	);
	process.exit(1);
}
const token = await createInvite(openMigratedDb(), email, role, null);
console.log(`Undangan berlaku 24 jam untuk ${email} (${role}):`);
console.log(`${publicBaseUrl()}/undangan/${token}`);
