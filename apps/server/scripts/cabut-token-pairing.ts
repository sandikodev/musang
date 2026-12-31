import { revokePairingTokens } from '../src/lib/server/application/invites-tokens';
import { openMigratedDb } from '../src/lib/server/application/runtime';

const email = process.argv[2];
if (!email) {
	console.error('Pakai: bun apps/server/scripts/cabut-token-pairing.ts email@contoh.id');
	process.exit(1);
}
console.log(`Token dicabut: ${await revokePairingTokens(openMigratedDb(), email)}`);
