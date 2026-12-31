import { count } from 'drizzle-orm';
import type { Db } from '../db';
import * as schema from '../schema';

/** Kesiapan instance: database bisa dibaca. Melempar bila tidak. */
export async function readiness(db: Db): Promise<{ profiles: number }> {
	const rows = await db.select({ value: count() }).from(schema.monitoredProfiles);
	return { profiles: rows[0]?.value ?? 0 };
}
