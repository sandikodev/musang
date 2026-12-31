import { runMigrations } from '../src/lib/server/application/runtime';

// CLI tipis: migrasi dijalankan lewat composition root application/runtime.
const done = runMigrations();
console.log(
	done.length > 0 ? `Migrasi diterapkan: ${done.join(', ')}` : 'Database sudah mutakhir.'
);
