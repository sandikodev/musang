import { type Db, getDb, getSqlite } from '../db';
import { env } from '../env';
import { migrate } from '../migrate';

export type { Db };
/**
 * Titik komposisi (composition root) lapisan application: satu-satunya
 * pintu routes dan script operasional ke adapter db/env/migrate.
 * Routes tidak mengimpor db/schema/env langsung dan script tidak membuka
 * database sendiri; keduanya ditegakkan dependency-cruiser. Query dan
 * use-case hidup di modul application lain, bukan di sini.
 */
export { getDb };

/** Database siap pakai untuk script operasional: migrasi dulu, lalu Db. */
export function openMigratedDb(): Db {
	migrate(getSqlite());
	return getDb();
}

/** Jalankan migrasi saja; mengembalikan nama migrasi yang baru diterapkan. */
export function runMigrations(): string[] {
	return migrate(getSqlite());
}

/** URL publik instance, untuk tautan undangan sekali tampil. */
export function publicBaseUrl(): string {
	return env().BETTER_AUTH_URL;
}

/** Token permukaan CLI/MCP; undefined berarti API permukaan nonaktif. */
export function surfaceToken(): string | undefined {
	return env().MUSANG_SURFACE_TOKEN;
}

/** Token bridge mailbox; undefined berarti API bridge nonaktif. */
export function bridgeToken(): string | undefined {
	return env().MUSANG_BRIDGE_TOKEN;
}
