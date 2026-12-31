import { addProfilesByEmail } from '../src/lib/server/application/profiles';
import { openMigratedDb } from '../src/lib/server/application/runtime';
import { parseEmailList } from '../src/lib/server/application/shared';

// Cukup daftar email, satu per argumen atau dipisah spasi/koma/baris baru.
const input = process.argv.slice(2).join(' ');
const emails = parseEmailList(input);
if (emails.length === 0) {
	console.error('Pakai: bun apps/server/scripts/tambah-akun.ts email1@contoh.id email2@contoh.id');
	process.exit(1);
}
const result = await addProfilesByEmail(openMigratedDb(), emails);
console.log(`Ditambahkan: ${result.added.length ? result.added.join(', ') : '-'}`);
console.log(`Sudah ada: ${result.existing.length ? result.existing.join(', ') : '-'}`);
