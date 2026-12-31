import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { env } from './env';
import * as schema from './schema';

export type Db = ReturnType<typeof createDb>['db'];

export function openDatabase(path: string): Database {
	if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
	const sqlite = new Database(path, { create: true });
	sqlite.exec('PRAGMA journal_mode = WAL;');
	sqlite.exec('PRAGMA synchronous = NORMAL;');
	sqlite.exec('PRAGMA busy_timeout = 5000;');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	return sqlite;
}

export function createDb(path: string) {
	const sqlite = openDatabase(path);
	const db = drizzle(sqlite, { schema });
	return { db, sqlite };
}

let singleton: ReturnType<typeof createDb> | null = null;

export function getDb(): Db {
	if (!singleton) singleton = createDb(env().DATABASE_PATH);
	return singleton.db;
}

export function getSqlite(): Database {
	if (!singleton) singleton = createDb(env().DATABASE_PATH);
	return singleton.sqlite;
}
