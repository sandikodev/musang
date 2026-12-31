import { revokePairingTokens } from '../src/lib/server/application/invites-tokens';
import { getDb, getSqlite } from '../src/lib/server/db';
import { migrate } from '../src/lib/server/migrate';

const email = process.argv[2];
if (!email) {
	console.error('Pakai: bun apps/server/scripts/cabut-token-pairing.ts email@contoh.id');
	process.exit(1);
}
migrate(getSqlite());
console.log(`Token dicabut: ${await revokePairingTokens(getDb(), email)}`);
