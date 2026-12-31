import type { Database } from 'bun:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Migrator sederhana: menerapkan drizzle/*.sql berurutan nama, sekali saja,
 * tercatat di tabel schema_migrations. SQL ter-commit dan direview manual.
 */
export function migrate(sqlite: Database, dir = join(process.cwd(), 'drizzle')): string[] {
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
