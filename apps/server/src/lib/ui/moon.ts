/**
 * Logika murni cincin/fase bulan sisa kuota untuk hero dashboard.
 * Tanpa data (null/NaN) tidak ada geometri/fase: UI tidak mengklaim apa pun.
 */

export type MoonPhase = 'penuh' | 'hampir-penuh' | 'separuh' | 'sabit' | 'habis';

function fraction(sisa: number | null): number | null {
	if (sisa === null || !Number.isFinite(sisa)) return null;
	return Math.min(100, Math.max(0, sisa)) / 100;
}

/** Geometri cincin SVG: keliling dan offset dash untuk fraksi sisa. */
export function ringGeometry(
	sisa: number | null,
	radius: number
): { fraction: number; circumference: number; dashOffset: number } | null {
	const f = fraction(sisa);
	if (f === null) return null;
	const circumference = 2 * Math.PI * radius;
	return { fraction: f, circumference, dashOffset: circumference * (1 - f) };
}

/** Fase bulan dari sisa kuota: penuh saat lega, sabit saat menipis. */
export function moonPhase(sisa: number | null): MoonPhase | null {
	const f = fraction(sisa);
	if (f === null) return null;
	if (f >= 0.9) return 'penuh';
	if (f >= 0.6) return 'hampir-penuh';
	if (f >= 0.35) return 'separuh';
	if (f > 0) return 'sabit';
	return 'habis';
}

export const MOON_PHASE_LABEL: Record<MoonPhase, string> = {
	penuh: 'Bulan penuh',
	'hampir-penuh': 'Bulan hampir penuh',
	separuh: 'Bulan separuh',
	sabit: 'Bulan sabit',
	habis: 'Bulan habis'
};
