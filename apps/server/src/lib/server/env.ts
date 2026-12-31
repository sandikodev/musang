import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import * as v from 'valibot';

/**
 * Path database relatif dijangkar ke root repo (folder berisi bun.lock),
 * bukan cwd proses. Dengan begitu `./data/app.db` selalu berarti
 * `<root>/data/app.db` entah server dijalankan dari root, dari
 * apps/server, atau dari image Docker (/app). Path absolut tidak diubah.
 */
function resolveDatabasePath(path: string): string {
	if (isAbsolute(path)) return path;
	let dir = import.meta.dir;
	for (let i = 0; i < 10; i++) {
		if (existsSync(join(dir, 'bun.lock'))) return join(dir, path);
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return join(process.cwd(), path);
}

const optionalSecret = v.optional(v.pipe(v.string(), v.minLength(1)));
const base64Url = (label: string, min: number, max: number) =>
	v.optional(
		v.pipe(
			v.string(),
			v.minLength(min, `${label} tidak valid`),
			v.maxLength(max, `${label} tidak valid`),
			v.regex(/^[A-Za-z0-9_-]+$/, `${label} harus base64url tanpa padding`)
		)
	);

const EnvSchema = v.pipe(
	v.object({
		DATABASE_PATH: v.optional(v.string(), './data/app.db'),
		BETTER_AUTH_URL: v.optional(v.pipe(v.string(), v.url()), 'http://localhost:3000'),
		BETTER_AUTH_SECRET: v.pipe(
			v.string(),
			v.minLength(32, 'BETTER_AUTH_SECRET minimal 32 karakter')
		),
		// Opsional: bila diset, /setup mewajibkannya (hardening). Bila kosong,
		// setup hanya terbuka saat nol user lalu tertutup permanen (ADR 0009).
		SETUP_TOKEN: v.optional(v.pipe(v.string(), v.minLength(16, 'SETUP_TOKEN minimal 16 karakter'))),
		PAIRING_MASTER_SECRET: v.pipe(
			v.string(),
			v.minLength(32, 'PAIRING_MASTER_SECRET minimal 32 karakter')
		),
		// Web Push (opsional; tanpa ini kanal push nonaktif dan terlihat di admin).
		// Buat pasangan kunci: bun run server:vapid
		VAPID_PUBLIC_KEY: base64Url('VAPID_PUBLIC_KEY', 80, 100),
		VAPID_PRIVATE_KEY: base64Url('VAPID_PRIVATE_KEY', 40, 60),
		VAPID_SUBJECT: v.optional(
			v.pipe(
				v.string(),
				v.regex(/^(mailto:.+@.+|https:\/\/.+)$/, 'VAPID_SUBJECT harus mailto: atau https://')
			),
			'mailto:admin@localhost'
		),
		// Kanal fallback opsional. Token tidak pernah ditampilkan di UI/log.
		TELEGRAM_BOT_TOKEN: optionalSecret,
		TELEGRAM_CHAT_ID: v.optional(v.pipe(v.string(), v.regex(/^-?\d+$/))),
		EMAIL_WEBHOOK_URL: v.optional(v.pipe(v.string(), v.url())),
		EMAIL_WEBHOOK_TOKEN: optionalSecret,
		EMAIL_ALERT_TO: v.optional(v.pipe(v.string(), v.email())),
		// Hanya penanda konfigurasi backup untuk halaman admin; URL tidak diekspos.
		LITESTREAM_REPLICA_URL: optionalSecret,
		// Token bearer read-only untuk permukaan CLI/MCP (ADR 0008). Kosong =
		// API permukaan nonaktif. Minimal 32 karakter bila diisi.
		MUSANG_SURFACE_TOKEN: v.optional(
			v.pipe(v.string(), v.minLength(32, 'MUSANG_SURFACE_TOKEN minimal 32 karakter'))
		),
		// Token bridge terpisah scope tulis mailbox (ADR 0008). Kosong =
		// API bridge nonaktif. Token permukaan read-only tidak bisa menulis.
		MUSANG_BRIDGE_TOKEN: v.optional(
			v.pipe(v.string(), v.minLength(32, 'MUSANG_BRIDGE_TOKEN minimal 32 karakter'))
		)
	}),
	v.check(
		(input) => Boolean(input.VAPID_PUBLIC_KEY) === Boolean(input.VAPID_PRIVATE_KEY),
		'VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY harus diisi berpasangan'
	),
	v.check(
		(input) => Boolean(input.TELEGRAM_BOT_TOKEN) === Boolean(input.TELEGRAM_CHAT_ID),
		'TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID harus diisi berpasangan'
	),
	v.check(
		(input) => !input.EMAIL_WEBHOOK_URL || Boolean(input.EMAIL_ALERT_TO),
		'EMAIL_ALERT_TO wajib bila EMAIL_WEBHOOK_URL diisi'
	)
);

export type Env = v.InferOutput<typeof EnvSchema>;

let cached: Env | null = null;

/** Env dibaca dan divalidasi sekali; gagal cepat bila secret belum diisi. */
export function env(): Env {
	if (cached) return cached;
	const parsed = v.safeParse(EnvSchema, {
		DATABASE_PATH: process.env.DATABASE_PATH,
		BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
		BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
		SETUP_TOKEN: process.env.SETUP_TOKEN || undefined,
		PAIRING_MASTER_SECRET: process.env.PAIRING_MASTER_SECRET,
		VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || undefined,
		VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || undefined,
		VAPID_SUBJECT: process.env.VAPID_SUBJECT || undefined,
		TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || undefined,
		TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID || undefined,
		EMAIL_WEBHOOK_URL: process.env.EMAIL_WEBHOOK_URL || undefined,
		EMAIL_WEBHOOK_TOKEN: process.env.EMAIL_WEBHOOK_TOKEN || undefined,
		EMAIL_ALERT_TO: process.env.EMAIL_ALERT_TO || undefined,
		LITESTREAM_REPLICA_URL: process.env.LITESTREAM_REPLICA_URL || undefined,
		MUSANG_SURFACE_TOKEN: process.env.MUSANG_SURFACE_TOKEN || undefined,
		MUSANG_BRIDGE_TOKEN: process.env.MUSANG_BRIDGE_TOKEN || undefined
	});
	if (!parsed.success) {
		const issues = parsed.issues.map((issue) => issue.message).join('; ');
		throw new Error(`Konfigurasi env tidak valid: ${issues}. Lihat apps/server/.env.example.`);
	}
	cached = { ...parsed.output, DATABASE_PATH: resolveDatabasePath(parsed.output.DATABASE_PATH) };
	return cached;
}
