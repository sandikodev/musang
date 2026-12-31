import { evaluateAlerts } from '../src/lib/server/application/alerts';
import { processOutbox } from '../src/lib/server/application/outbox';
import { listProfiles } from '../src/lib/server/application/profiles';
import { configuredAlertChannels, setSetting } from '../src/lib/server/application/shared';
import { getDb, getSqlite } from '../src/lib/server/db';
import { migrate } from '../src/lib/server/migrate';

// Dijalankan systemd timer tiap menit di produksi; aman dijalankan berulang.
// Satu job idempoten: evaluasi alert, lalu kirim outbox yang jatuh tempo.
migrate(getSqlite());
const db = getDb();
const profiles = await listProfiles(db, { id: 'system', role: 'admin' });
const alerts = await evaluateAlerts(db, profiles, Date.now(), configuredAlertChannels());
await setSetting(db, 'last_sweep_at', new Date().toISOString());
const outbox = await processOutbox(db);
console.log(
	`Sweep alert: ${alerts.opened} dibuka, ${alerts.resolved} selesai. ` +
		`Outbox: ${outbox.sent} terkirim, ${outbox.retried} dijadwalkan ulang, ` +
		`${outbox.failed} gagal, ${outbox.removedSubscriptions} subscription mati dibersihkan.`
);
