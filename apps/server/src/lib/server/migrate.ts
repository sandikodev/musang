import type { Database } from 'bun:sqlite';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Migrator sederhana: menerapkan apps/server/drizzle/*.sql berurutan nama,
 * sekali saja, tercatat di tabel schema_migrations. SQL ter-commit dan
 * direview manual. Direktori bawaan dicari relatif terhadap file ini
 * (bukan cwd) supaya script operasional jalan dari folder mana pun;
 * kandidat cwd dipertahankan untuk layout image lama.
 */
function defaultMigrationsDir(): string {
	const candidates = [
		join(import.meta.dir, '../../../drizzle'),
		join(process.cwd(), 'apps/server/drizzle'),
		join(process.cwd(), 'drizzle')
	];
	return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0] ?? 'drizzle';
}

export function migrate(sqlite: Database, dir = defaultMigrationsDir()): string[] {
	sqlite.exec(
		'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at integer NOT NULL)'
	);
	const applied = new Set(
		sqlite
			.query('SELECT name FROM schema_migrations')
			.all()
			.map((row) => (row as { name: string }).name)
	);
	const files = readdirSync(dir)
		.filter((file) => file.endsWith('.sql'))
		.sort();
	const done: string[] = [];
	for (const file of files) {
		if (applied.has(file)) continue;
		const sql = readFileSync(join(dir, file), 'utf8');
		sqlite.transaction(() => {
			sqlite.exec(sql);
			sqlite
				.query('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)')
				.run(file, Date.now());
		})();
		done.push(file);
	}
	return done;
}
