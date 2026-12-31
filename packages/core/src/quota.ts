export type ProfileStatus = 'siap' | 'sibuk' | 'istirahat' | 'bermasalah';

export interface ProfileSnapshot {
	profileId: string;
	email: string;
	label: string;
	plan: string | null;
	claimed: boolean;
	usedPercent: number | null;
	/** Terpakai additional tokens (%), terpisah dari kuota mingguan. */
	additionalUsedPercent?: number | null;
	resetAt: number | null;
	lastSeenAt: number | null;
	status: ProfileStatus;
	currentTask: string | null;
}

export type QuotaState = 'aman' | 'menipis' | 'kritis' | 'basi' | 'belum-ada-data';

export const THRESHOLD_MENIPIS = 80;
export const THRESHOLD_KRITIS = 95;
export const STALE_MS = 24 * 60 * 60 * 1000;

export function quotaState(profile: ProfileSnapshot, now: number): QuotaState {
	if (profile.usedPercent === null || profile.lastSeenAt === null) return 'belum-ada-data';
	if (now - profile.lastSeenAt > STALE_MS) return 'basi';
	if (profile.usedPercent >= THRESHOLD_KRITIS) return 'kritis';
	if (profile.usedPercent >= THRESHOLD_MENIPIS) return 'menipis';
	return 'aman';
}

export const QUOTA_LABEL: Record<QuotaState, string> = {
	aman: 'Aman',
	menipis: 'Menipis',
	kritis: 'Kritis',
	basi: 'Data basi',
	'belum-ada-data': 'Belum ada data kuota'
};

/** Akun paling siap dipakai di atas: ada data segar, sisa kuota terbesar lebih dulu. */
export function sortByReadiness(profiles: ProfileSnapshot[], now: number): ProfileSnapshot[] {
	const rank = (profile: ProfileSnapshot): number => {
		const state = quotaState(profile, now);
		if (state === 'aman') return 0;
		if (state === 'menipis') return 1;
		if (state === 'kritis') return 2;
		if (state === 'basi') return 3;
		return 4;
	};
	return [...profiles].sort((a, b) => {
		const byRank = rank(a) - rank(b);
		if (byRank !== 0) return byRank;
		const byUsed = (a.usedPercent ?? 101) - (b.usedPercent ?? 101);
		if (byUsed !== 0) return byUsed;
		return a.email.localeCompare(b.email);
	});
}

export type AlertKind = 'kuota-menipis' | 'kuota-kritis' | 'data-basi';

export interface DesiredAlert {
	kind: AlertKind;
	message: string;
}

/** Alert yang seharusnya aktif untuk satu profil pada waktu `now`. */
export function desiredAlerts(profile: ProfileSnapshot, now: number): DesiredAlert[] {
	const state = quotaState(profile, now);
	if (state === 'kritis') {
		return [
			{ kind: 'kuota-kritis', message: `Kuota ${profile.label} kritis (${profile.usedPercent}%).` }
		];
	}
	if (state === 'menipis') {
		return [
			{
				kind: 'kuota-menipis',
				message: `Kuota ${profile.label} menipis (${profile.usedPercent}%).`
			}
		];
	}
	if (state === 'basi') {
		return [
			{
				kind: 'data-basi',
				message: `Data ${profile.label} basi, belum check-in lebih dari 24 jam.`
			}
		];
	}
	return [];
}

/**
 * Sisa gabungan kuota mingguan + additional tokens sebagai persen dari
 * total kedua meter. Null bila salah satu meter belum ada datanya, agar
 * total tidak mengarang dari data separuh.
 */
export function totalRemainingPercent(profile: ProfileSnapshot): number | null {
	if (profile.usedPercent === null || profile.additionalUsedPercent == null) return null;
	const remaining =
		Math.max(0, 100 - profile.usedPercent) + Math.max(0, 100 - profile.additionalUsedPercent);
	return remaining / 2;
}

export interface ResetCalendarEntry {
	profileId: string;
	label: string;
	resetAt: number;
	stale: boolean;
}

/**
 * Kalender reset: reset mendatang saja (resetAt > now), terurut paling
 * dekat dulu, seri diurutkan label. Reset yang sudah lewat dan akun
 * tanpa reset diketahui tidak dikarang masuk daftar. Dipakai dashboard
 * server dan presentasi UI dari satu sumber yang sama.
 */
export function resetCalendar(profiles: ProfileSnapshot[], now: number): ResetCalendarEntry[] {
	return profiles
		.filter((profile) => profile.resetAt !== null && profile.resetAt > now)
		.map((profile) => ({
			profileId: profile.profileId,
			label: profile.label,
			resetAt: profile.resetAt as number,
			stale: quotaState(profile, now) === 'basi'
		}))
		.sort((a, b) => a.resetAt - b.resetAt || a.label.localeCompare(b.label));
}
