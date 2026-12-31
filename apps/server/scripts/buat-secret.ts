import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateVapidKeys } from '../src/lib/server/push/web-push';

/**
 * Membuat/menambal .env produksi di server: secret acak kuat + pasangan
 * VAPID, izin file 600, dan TIDAK PERNAH mencetak nilai secret ke log.
 * Nilai yang sudah ada dipertahankan; yang kosong saja yang diisi.
 *
 * Pakai (di dalam container app atau mesin dengan Bun):
 *   bun apps/server/apps/server/scripts/buat-secret.ts --domain musang.contoh.id --email admin@contoh.id
 */

export function parseEnvText(text: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const line of text.split('\n')) {
		const match = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)$/);
		if (match?.[1]) map.set(match[1], match[2] ?? '');
	}
	return map;
}

function randomSecret(bytes = 48): string {
	const buf = new Uint8Array(bytes);
	crypto.getRandomValues(buf);
	let binary = '';
	for (const byte of buf) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export interface SecretOptions {
	domain?: string | undefined;
	email?: string | undefined;
}

const ORDER: [string, string][] = [
	['DOMAIN', 'Domain publik tanpa https://'],
	['BETTER_AUTH_URL', 'URL publik persis; passkey terikat ke domain ini'],
	['BETTER_AUTH_SECRET', 'Secret sesi/auth; menggantinya membatalkan sesi'],
	['SETUP_TOKEN', 'Token membuat admin pertama di /setup'],
	['PAIRING_MASTER_SECRET', 'Secret turunan token pairing; menggantinya membatalkan token'],
	['DATABASE_PATH', 'Path database di container'],
	['HOST', 'Alamat dengar di container'],
	['PORT', 'Port di container'],
	['APP_IMAGE_TAG', 'Tag image aktif (diisi script deploy)'],
	['APP_VERSION', 'Versi aplikasi untuk label image'],
	['GIT_SHA', 'Git SHA image aktif (diisi script deploy)'],
	['VAPID_PUBLIC_KEY', 'Kunci publik Web Push'],
	['VAPID_PRIVATE_KEY', 'Kunci privat Web Push; mengganti pasangan membatalkan subscription'],
	['VAPID_SUBJECT', 'Kontak pemilik push (mailto:)'],
	['LITESTREAM_BUCKET', 'Bucket backup S3/R2 (isi langsung di server)'],
	['LITESTREAM_REGION', 'Region bucket; R2 memakai auto'],
	['LITESTREAM_ENDPOINT', 'Endpoint R2/S3-compatible; kosong untuk AWS S3'],
	['LITESTREAM_ACCESS_KEY_ID', 'Kredensial backup least-privilege'],
	['LITESTREAM_SECRET_ACCESS_KEY', 'Kredensial backup least-privilege'],
	['LITESTREAM_REPLICA_URL', 'Penanda backup terkonfigurasi untuk halaman admin'],
	['TELEGRAM_BOT_TOKEN', 'Opsional: bot Telegram untuk alert fallback'],
	['TELEGRAM_CHAT_ID', 'Opsional: chat tujuan alert Telegram'],
	['EMAIL_WEBHOOK_URL', 'Opsional: webhook HTTPS pengirim email alert'],
	['EMAIL_WEBHOOK_TOKEN', 'Opsional: token webhook email'],
	['EMAIL_ALERT_TO', 'Opsional: alamat email tujuan alert']
];

export async function buildEnv(
	existing: Map<string, string>,
	options: SecretOptions
): Promise<{ text: string; filled: string[] }> {
	const values = new Map(existing);
	const filled: string[] = [];
	const setIfEmpty = (key: string, value: string) => {
		if (!values.get(key)) {
			values.set(key, value);
			filled.push(key);
		}
	};

	if (options.domain) {
		values.set('DOMAIN', options.domain);
		values.set('BETTER_AUTH_URL', `https://${options.domain}`);
	}
	setIfEmpty('DOMAIN', 'musang.contoh.id');
	setIfEmpty('BETTER_AUTH_URL', `https://${values.get('DOMAIN')}`);
	setIfEmpty('BETTER_AUTH_SECRET', randomSecret());
	setIfEmpty('SETUP_TOKEN', randomSecret(32));
	setIfEmpty('PAIRING_MASTER_SECRET', randomSecret());
	setIfEmpty('DATABASE_PATH', '/data/app.db');
	setIfEmpty('HOST', '0.0.0.0');
	setIfEmpty('PORT', '3000');
	setIfEmpty('APP_IMAGE_TAG', 'latest');
	setIfEmpty('APP_VERSION', '0.1.0');
	setIfEmpty('GIT_SHA', 'unknown');
	if (!values.get('VAPID_PUBLIC_KEY') || !values.get('VAPID_PRIVATE_KEY')) {
		const keys = await generateVapidKeys();
		values.set('VAPID_PUBLIC_KEY', keys.publicKey);
		values.set('VAPID_PRIVATE_KEY', keys.privateKey);
		filled.push('VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY');
	}
	if (options.email) values.set('VAPID_SUBJECT', `mailto:${options.email}`);
	setIfEmpty('VAPID_SUBJECT', 'mailto:admin@contoh.id');
	setIfEmpty('LITESTREAM_REGION', 'auto');

	const lines = [
		'# Konfigurasi produksi Musang Online. JANGAN commit, JANGAN kirim lewat chat.',
		'# Dibuat/ditambal oleh apps/server/scripts/buat-secret.ts; nilai lama dipertahankan.',
		''
	];
	const known = new Set<string>();
	for (const [key, comment] of ORDER) {
		known.add(key);
		lines.push(`# ${comment}`, `${key}=${values.get(key) ?? ''}`, '');
	}
	for (const [key, value] of values) {
		if (!known.has(key)) lines.push(`${key}=${value}`);
	}
	return { text: `${lines.join('\n').trimEnd()}\n`, filled };
}

export async function writeEnvFile(
	path: string,
	options: SecretOptions
): Promise<{ filled: string[]; created: boolean }> {
	const created = !existsSync(path);
	const existing = created ? new Map<string, string>() : parseEnvText(readFileSync(path, 'utf8'));
	const { text, filled } = await buildEnv(existing, options);
	writeFileSync(path, text, { mode: 0o600 });
	chmodSync(path, 0o600);
	return { filled, created };
}

if (import.meta.main) {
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
}
