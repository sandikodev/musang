/**
 * Riwayat kuota dan prediksi pace (roadmap Musang). Semua fungsi murni:
 * masukan titik snapshot nyata dari check-in, keluaran estimasi jujur.
 * Tanpa data cukup, hasilnya `data-kurang` — tidak ada angka karangan.
 */
export interface QuotaHistoryPoint {
	recordedAt: number;
	usedPercent: number;
	additionalUsedPercent: number | null;
}

export type PaceStatus = 'data-kurang' | 'aman' | 'habis-sebelum-reset' | 'sudah-habis';

export interface PaceEstimate {
	status: PaceStatus;
	/** Kenaikan terpakai per jam dari segmen terakhir; null bila data kurang. */
	ratePerHour: number | null;
	/** Perkiraan waktu kuota mencapai 100%; null bila tidak terproyeksi. */
	exhaustAt: number | null;
	/** Proyeksi terpakai (%) pada waktu reset; null tanpa reset/data. */
	projectedUsedAtReset: number | null;
	pointsUsed: number;
}

const HOUR_MS = 60 * 60 * 1000;
/** Pace hanya dihitung dari segmen minimal 1 jam dan 2 titik. */
export const PACE_MIN_SPAN_MS = HOUR_MS;
/** Penurunan besar dianggap reset kuota: segmen lama tidak ikut dihitung. */
const RESET_DROP_PERCENT = 5;

function lastSegment(points: QuotaHistoryPoint[]): QuotaHistoryPoint[] {
	const sorted = [...points]
		.filter((point) => Number.isFinite(point.usedPercent))
		.sort((a, b) => a.recordedAt - b.recordedAt);
	let start = 0;
	for (let i = 1; i < sorted.length; i++) {
		const prev = sorted[i - 1];
		const current = sorted[i];
		if (prev && current && prev.usedPercent - current.usedPercent > RESET_DROP_PERCENT) {
			start = i;
		}
	}
	return sorted.slice(start);
}

/**
 * Estimasi pace dari snapshot berurutan memakai regresi linear sederhana
 * pada segmen setelah reset terakhir. `resetAt` boleh null.
 */
export function paceEstimate(
	points: QuotaHistoryPoint[],
	resetAt: number | null,
	now: number
): PaceEstimate {
	const segment = lastSegment(points);
	const last = segment[segment.length - 1];
	if (!last) {
		return {
			status: 'data-kurang',
			ratePerHour: null,
			exhaustAt: null,
			projectedUsedAtReset: null,
			pointsUsed: 0
		};
	}
	if (last.usedPercent >= 100) {
		return {
			status: 'sudah-habis',
			ratePerHour: null,
			exhaustAt: last.recordedAt,
			projectedUsedAtReset: 100,
			pointsUsed: segment.length
		};
	}
	const first = segment[0];
	if (!first || segment.length < 2 || last.recordedAt - first.recordedAt < PACE_MIN_SPAN_MS) {
		return {
			status: 'data-kurang',
			ratePerHour: null,
			exhaustAt: null,
			projectedUsedAtReset: null,
			pointsUsed: segment.length
		};
	}
	// Regresi linear terpakai (%) terhadap waktu (jam sejak titik pertama).
	const xs = segment.map((point) => (point.recordedAt - first.recordedAt) / HOUR_MS);
	const ys = segment.map((point) => point.usedPercent);
	const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
	const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length;
	let numerator = 0;
	let denominator = 0;
	for (let i = 0; i < xs.length; i++) {
		const dx = (xs[i] ?? 0) - meanX;
		numerator += dx * ((ys[i] ?? 0) - meanY);
		denominator += dx * dx;
	}
	const ratePerHour = denominator === 0 ? 0 : numerator / denominator;
	if (ratePerHour <= 0) {
		return {
			status: 'aman',
			ratePerHour: 0,
			exhaustAt: null,
			projectedUsedAtReset: last.usedPercent,
			pointsUsed: segment.length
		};
	}
	const hoursToExhaust = (100 - last.usedPercent) / ratePerHour;
	const exhaustAt = Math.max(now, last.recordedAt) + hoursToExhaust * HOUR_MS;
	const projectedUsedAtReset =
		resetAt === null
			? null
			: Math.min(
					100,
					last.usedPercent + ratePerHour * Math.max(0, (resetAt - last.recordedAt) / HOUR_MS)
				);
	return {
		status: resetAt !== null && exhaustAt < resetAt ? 'habis-sebelum-reset' : 'aman',
		ratePerHour,
		exhaustAt,
		projectedUsedAtReset,
		pointsUsed: segment.length
	};
}

/** Saring titik dalam jendela hari terakhir, urut waktu naik. */
export function historyWindow(
	points: QuotaHistoryPoint[],
	days: number,
	now: number
): QuotaHistoryPoint[] {
	const since = now - days * 24 * HOUR_MS;
	return [...points]
		.filter((point) => point.recordedAt >= since && point.recordedAt <= now)
		.sort((a, b) => a.recordedAt - b.recordedAt);
}
