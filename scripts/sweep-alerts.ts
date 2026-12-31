import { evaluateAlerts } from '../src/lib/server/application/alerts';
import { listProfiles } from '../src/lib/server/application/profiles';
import { getDb, getSqlite } from '../src/lib/server/db';
import { migrate } from '../src/lib/server/migrate';

// Dijalankan systemd timer tiap menit di produksi; aman dijalankan berulang.
migrate(getSqlite());
const profiles = await listProfiles(getDb(), { id: 'system', role: 'admin' });
const result = await evaluateAlerts(getDb(), profiles);
console.log(`Sweep alert: ${result.opened} dibuka, ${result.resolved} selesai.`);
