import { openMigratedDb } from '../src/lib/server/application/runtime';
import { runSweep } from '../src/lib/server/application/sweep';

// CLI tipis: orkestrasi sweep ada di application/sweep.ts.
const { alerts, outbox } = await runSweep(openMigratedDb());
console.log(
	`Sweep alert: ${alerts.opened} dibuka, ${alerts.resolved} selesai. ` +
		`Outbox: ${outbox.sent} terkirim, ${outbox.retried} dijadwalkan ulang, ` +
		`${outbox.failed} gagal, ${outbox.removedSubscriptions} subscription mati dibersihkan.`
);
