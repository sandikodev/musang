/**
 * Titik komposisi untuk routes: satu-satunya pintu routes ke database.
 * Routes tidak mengimpor db/schema langsung (ditegakkan dependency-cruiser);
 * semua query hidup di lapisan application.
 */
export { getDb } from '../db';
