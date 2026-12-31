import { createPairingToken } from '../src/lib/server/application/invites-tokens';
import { getDb, getSqlite } from '../src/lib/server/db';
import { migrate } from '../src/lib/server/migrate';

const email = process.argv[2];
if (!email) {
	console.error('Pakai: bun apps/server/scripts/buat-token-pairing.ts email@contoh.id');
	process.exit(1);
}
migrate(getSqlite());
const token = await createPairingToken(getDb(), email);
console.log('Token pairing (tampil sekali, simpan di tempat aman):');
console.log(token);
