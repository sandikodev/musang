import { createPairingToken } from '../src/lib/server/application/invites-tokens';
import { openMigratedDb } from '../src/lib/server/application/runtime';

const email = process.argv[2];
if (!email) {
	console.error('Pakai: bun apps/server/scripts/buat-token-pairing.ts email@contoh.id');
	process.exit(1);
}
const token = await createPairingToken(openMigratedDb(), email);
console.log('Token pairing (tampil sekali, simpan di tempat aman):');
console.log(token);
