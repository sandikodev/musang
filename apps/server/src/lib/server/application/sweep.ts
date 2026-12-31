import type { Db } from '../db';
import { evaluateAlerts } from './alerts';
import { processOutbox } from './outbox';
import { listProfiles } from './profiles';
import { configuredAlertChannels, setSetting } from './shared';

/**
 * Satu job sweep idempoten: evaluasi alert, catat waktu sweep, lalu kirim
 * outbox yang jatuh tempo. Dijalankan systemd timer tiap menit lewat
 * script tipis scripts/sweep-alerts.ts; aman dijalankan berulang.
 */
export async function runSweep(db: Db, now = Date.now()) {
	const profiles = await listProfiles(db, { id: 'system', role: 'admin' }, now);
	const alerts = await evaluateAlerts(db, profiles, now, configuredAlertChannels());
	await setSetting(db, 'last_sweep_at', new Date(now).toISOString());
	const outbox = await processOutbox(db);
	return { alerts, outbox };
}
