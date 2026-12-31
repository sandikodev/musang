import { getSqlite } from '../src/lib/server/db';
import { migrate } from '../src/lib/server/migrate';

const done = migrate(getSqlite());
console.log(
	done.length > 0 ? `Migrasi diterapkan: ${done.join(', ')}` : 'Database sudah mutakhir.'
);
