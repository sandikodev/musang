import { asc, eq, gte } from 'drizzle-orm';
import type { Db } from '../db';
import * as schema from '../schema';

/**
 * Export riwayat kuota read-only untuk permukaan (CLI/MCP/script pemilik).
 * Label saja, tanpa email penuh secara default: token permukaan tidak
 * menjadi jalur kebocoran daftar email.
 */
export interface ExportRow {
	label: string;
	recordedAt: string;
	usedPercent: number;
	additionalUsedPercent: number | null;
	resetAt: string | null;
	source: string;
}

export async function exportHistory(
	db: Db,
	days: number,
	now = Date.now()
): Promise<{ version: 1; generatedAt: string; days: number; rows: ExportRow[] }> {
	const boundedDays = Math.min(365, Math.max(1, Math.floor(days) || 30));
	const since = new Date(now - boundedDays * 24 * 60 * 60 * 1000);
	const rows = await db
		.select({
			label: schema.monitoredProfiles.label,
			usedPercent: schema.quotaSnapshots.usedPercent,
			additionalUsedPercent: schema.quotaSnapshots.additionalUsedPercent,
			resetAt: schema.quotaSnapshots.resetAt,
			source: schema.quotaSnapshots.source,
			recordedAt: schema.quotaSnapshots.recordedAt
		})
		.from(schema.quotaSnapshots)
		.innerJoin(
			schema.monitoredProfiles,
			eq(schema.monitoredProfiles.id, schema.quotaSnapshots.profileId)
		)
		.where(gte(schema.quotaSnapshots.recordedAt, since))
		.orderBy(asc(schema.quotaSnapshots.recordedAt))
		.limit(10000);
	return {
		version: 1,
		generatedAt: new Date(now).toISOString(),
		days: boundedDays,
		rows: rows.map((row) => ({
			label: row.label,
			recordedAt: row.recordedAt.toISOString(),
			usedPercent: row.usedPercent,
			additionalUsedPercent: row.additionalUsedPercent,
			resetAt: row.resetAt?.toISOString() ?? null,
			source: row.source
		}))
	};
}

function csvCell(value: string | number | null): string {
	if (value === null) return '';
	const text = String(value);
	return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function historyToCsv(rows: ExportRow[]): string {
	const header = 'label,recorded_at,used_percent,additional_used_percent,reset_at,source';
	const lines = rows.map((row) =>
		[
			csvCell(row.label),
			csvCell(row.recordedAt),
			csvCell(row.usedPercent),
			csvCell(row.additionalUsedPercent),
			csvCell(row.resetAt),
			csvCell(row.source)
		].join(',')
	);
	return `${[header, ...lines].join('\n')}\n`;
}
