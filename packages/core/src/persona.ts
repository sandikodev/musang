import type { ProfileStatus } from './quota';

/**
 * Kontrak persona registry (ADR 0008): kartu identitas satu akun Muse.
 * Ini tipe domain murni; penyimpanan dan otorisasi hidup di daemon.
 */
export type TrustLevel = 'rendah' | 'sedang' | 'tinggi';

export interface PersonaCard {
	profileId: string;
	/** Nama tampil persona, bukan email login. */
	name: string;
	role: string;
	skills: string[];
	/** Gaya/soul singkat yang dideklarasikan pemilik akun. */
	soul: string | null;
	/** Cakupan memori yang boleh dibagikan ke akun lain. */
	memoryScope: string;
	/** Kemampuan yang dideklarasikan; tidak pernah menaikkan izin penerima. */
	capabilities: string[];
	trust: TrustLevel;
	status: ProfileStatus;
	lastSeenAt: number | null;
}

export type PresenceState = 'online' | 'baru-saja' | 'basi' | 'belum-pernah';

/** Presence jujur dari check-in terakhir; basi tidak pernah diklaim online. */
export const PRESENCE_ONLINE_MS = 5 * 60 * 1000;
export const PRESENCE_RECENT_MS = 60 * 60 * 1000;

export function presenceState(lastSeenAt: number | null, now: number): PresenceState {
	if (lastSeenAt === null) return 'belum-pernah';
	const age = now - lastSeenAt;
	if (age <= PRESENCE_ONLINE_MS) return 'online';
	if (age <= PRESENCE_RECENT_MS) return 'baru-saja';
	return 'basi';
}
