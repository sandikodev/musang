import type { ProfileSnapshot, QuotaState } from './quota';
import { quotaState, sortByReadiness, totalRemainingPercent } from './quota';

/**
 * Kontrak read-only permukaan CLI/MCP (ADR 0008). Daemon mengembalikan
 * bentuk ini; CLI dan MCP hanya menampilkannya. Email penuh tidak ikut:
 * label cukup untuk mengenali akun, dan permukaan token tidak perlu
 * menjadi jalur kebocoran daftar email.
 */
export interface SurfaceAccount {
	label: string;
	plan: string | null;
	claimed: boolean;
	status: ProfileSnapshot['status'];
	quotaState: QuotaState;
	usedPercent: number | null;
	additionalUsedPercent: number | null;
	additionalRemainingPercent: number | null;
	totalRemainingPercent: number | null;
	remainingPercent: number | null;
	resetAt: string | null;
	lastSeenAt: string | null;
}

export interface SurfaceStatus {
	version: 1;
	generatedAt: string;
	accounts: SurfaceAccount[];
	bestAccount: { label: string; remainingPercent: number; resetAt: string | null } | null;
	counts: { total: number; withData: number; stale: number; critical: number };
}

function iso(ms: number | null): string | null {
	return ms === null ? null : new Date(ms).toISOString();
}

export function summarizeSurfaceStatus(profiles: ProfileSnapshot[], now: number): SurfaceStatus {
	const sorted = sortByReadiness(profiles, now);
	const accounts: SurfaceAccount[] = sorted.map((profile) => ({
		label: profile.label,
		plan: profile.plan,
		claimed: profile.claimed,
		status: profile.status,
		quotaState: quotaState(profile, now),
		usedPercent: profile.usedPercent,
		additionalUsedPercent: profile.additionalUsedPercent ?? null,
		additionalRemainingPercent:
			profile.additionalUsedPercent == null
				? null
				: Math.max(0, 100 - profile.additionalUsedPercent),
		totalRemainingPercent: totalRemainingPercent(profile),
		remainingPercent: profile.usedPercent === null ? null : Math.max(0, 100 - profile.usedPercent),
		resetAt: iso(profile.resetAt),
		lastSeenAt: iso(profile.lastSeenAt)
	}));
	// Rekomendasi, bukan rotasi: akun teratas yang datanya segar dan
	// kuotanya belum kritis. Bila tidak ada, jujur null.
	const best = accounts.find(
		(account) =>
			account.remainingPercent !== null &&
			(account.quotaState === 'aman' || account.quotaState === 'menipis')
	);
	return {
		version: 1,
		generatedAt: new Date(now).toISOString(),
		accounts,
		bestAccount: best
			? {
					label: best.label,
					remainingPercent: best.remainingPercent ?? 0,
					resetAt: best.resetAt
				}
			: null,
		counts: {
			total: accounts.length,
			withData: accounts.filter((a) => a.usedPercent !== null).length,
			stale: accounts.filter((a) => a.quotaState === 'basi').length,
			critical: accounts.filter((a) => a.quotaState === 'kritis').length
		}
	};
}
