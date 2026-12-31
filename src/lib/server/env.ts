import * as v from 'valibot';

const EnvSchema = v.object({
	DATABASE_PATH: v.optional(v.string(), './data/app.db'),
	BETTER_AUTH_URL: v.optional(v.pipe(v.string(), v.url()), 'http://localhost:3000'),
	BETTER_AUTH_SECRET: v.pipe(v.string(), v.minLength(32, 'BETTER_AUTH_SECRET minimal 32 karakter')),
	SETUP_TOKEN: v.pipe(v.string(), v.minLength(16, 'SETUP_TOKEN minimal 16 karakter')),
	PAIRING_MASTER_SECRET: v.pipe(
		v.string(),
		v.minLength(32, 'PAIRING_MASTER_SECRET minimal 32 karakter')
	)
});

export type Env = v.InferOutput<typeof EnvSchema>;

let cached: Env | null = null;

/** Env dibaca dan divalidasi sekali; gagal cepat bila secret belum diisi. */
export function env(): Env {
	if (cached) return cached;
	const parsed = v.safeParse(EnvSchema, {
		DATABASE_PATH: process.env.DATABASE_PATH,
		BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
		BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
		SETUP_TOKEN: process.env.SETUP_TOKEN,
		PAIRING_MASTER_SECRET: process.env.PAIRING_MASTER_SECRET
	});
	if (!parsed.success) {
		const issues = parsed.issues.map((issue) => issue.message).join('; ');
		throw new Error(`Konfigurasi env tidak valid: ${issues}. Lihat .env.example.`);
	}
	cached = parsed.output;
	return cached;
}
