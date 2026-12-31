import { writeEnvFile } from '../src/lib/server/application/env-file';

// CLI tipis: logika .env ada di application/env-file.ts.
// Pakai: bun apps/server/scripts/buat-secret.ts --domain musang.contoh.id --email admin@contoh.id
const args = process.argv.slice(2);
const nilaiFlag = (flag: string) => {
	const index = args.indexOf(flag);
	return index >= 0 ? args[index + 1] : undefined;
};
const output = nilaiFlag('--output') ?? '.env';
const domain = nilaiFlag('--domain');
const email = nilaiFlag('--email');
if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
	console.error(`Domain tidak valid: ${domain}`);
	process.exit(1);
}
const result = await writeEnvFile(output, { domain, email });
// Hanya nama variabel yang dilaporkan, tidak pernah nilainya.
console.log(
	result.created
		? `${output} dibuat dengan izin 600. Secret tidak ditampilkan.`
		: `${output} ditambal (izin 600). Diisi baru: ${result.filled.join(', ') || 'tidak ada'}.`
);
if (!domain) {
	console.log('Ingat: periksa DOMAIN dan BETTER_AUTH_URL di .env sebelum deploy.');
}
