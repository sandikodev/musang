import { type ProfileSnapshot, quotaState } from '@musang/core/quota';

/**
 * Presentasi murni untuk UI: semua angka diturunkan dari data nyata
 * (usedPercent, resetAt, lastSeenAt), tidak ada yang dikarang di sini.
 */

const MENIT_MS = 60_000;

/** Sisa kuota dari persen terpakai, dijepit ke 0–100. */
export function remainingPercent(usedPercent: number): number {
	return Math.min(100, Math.max(0, 100 - usedPercent));
}

/** Persen locale id-ID, maksimal satu desimal (72, 72,5). */
export function formatPercent(value: number): string {
	return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value);
}

function durasi(ms: number): string {
	const menitTotal = Math.round(ms / MENIT_MS);
	if (menitTotal < 1) return 'kurang dari 1 menit';
	if (menitTotal < 60) return `${menitTotal} menit`;
	const jam = Math.floor(menitTotal / 60);
	const menit = menitTotal % 60;
	if (jam < 24) return menit > 0 ? `${jam} jam ${menit} menit` : `${jam} jam`;
	const hari = Math.floor(jam / 24);
	const sisaJam = jam % 24;
	return sisaJam > 0 ? `${hari} hari ${sisaJam} jam` : `${hari} hari`;
}

/** Hitung mundur reset relatif: "dalam 2 jam 15 menit" / "sudah lewat 5 menit". */
export function relativeReset(resetAt: number, now: number): string {
	const selisih = resetAt - now;
	if (Math.abs(selisih) < MENIT_MS) return 'sekarang';
	return selisih > 0 ? `dalam ${durasi(selisih)}` : `sudah lewat ${durasi(-selisih)}`;
}

/** Umur data dari lastSeenAt: "baru saja" / "5 menit lalu" / "3 hari lalu". */
export function dataAge(lastSeenAt: number, now: number): string {
	const selisih = now - lastSeenAt;
	if (selisih < MENIT_MS) return 'baru saja';
	return `${durasi(selisih)} lalu`;
}

/** Timestamp absolut manusiawi, locale id-ID, zona eksplisit WIB (Asia/Jakarta). */
export function formatTimestamp(value: number | string | null): string {
	if (value === null || value === '') return 'belum pernah';
	const ms = typeof value === 'number' ? value : Date.parse(value);
	if (!Number.isFinite(ms)) return String(value);
	const teks = new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		timeZone: 'Asia/Jakarta'
	}).format(ms);
	return `${teks} WIB`;
}

/** State outbox mentah -> bahasa manusia; nilai tak dikenal ditampilkan apa adanya. */
export function outboxStateLabel(state: string): string {
	const label: Record<string, string> = {
		pending: 'menunggu kirim',
		sent: 'terkirim',
		failed: 'gagal kirim',
		skipped: 'dilewati'
	};
	return label[state] ?? state;
}

/** Kanal pengiriman mentah -> bahasa manusia. */
export function channelLabel(channel: string): string {
	const label: Record<string, string> = {
		push: 'Push',
		telegram: 'Telegram',
		email: 'Email'
	};
	return label[channel] ?? channel;
}

/**
 * Alasan singkat kartu teratas disebut paling siap, dari data nyata saja.
 * Null bila belum ada data kuota segar (termasuk data basi) sehingga klaim
 * "paling siap" tidak bisa dibuat; hero jatuh ke state jujur tanpa klaim.
 */
export function readinessReason(profile: ProfileSnapshot, now: number): string | null {
	if (profile.usedPercent === null || profile.lastSeenAt === null) return null;
	if (quotaState(profile, now) === 'basi') return null;
	const sisa = formatPercent(remainingPercent(profile.usedPercent));
	const bagian = [`sisa ${sisa}%`, `data ${dataAge(profile.lastSeenAt, now)}`];
	if (profile.resetAt !== null) {
		bagian.push(`reset ${relativeReset(profile.resetAt, now)}`);
	}
	return bagian.join(' · ');
}

/**
 * Label badge basi eksplisit beserta umur data ("Data basi · 3 hari
 * lalu"), atau null bila data segar/belum pernah ada. Badge tidak pernah
 * hanya mengandalkan warna: kata "basi" dan umurnya selalu terbaca.
 */
export function staleBadgeLabel(profile: ProfileSnapshot, now: number): string | null {
	if (quotaState(profile, now) !== 'basi' || profile.lastSeenAt === null) return null;
	return `Data basi · ${dataAge(profile.lastSeenAt, now)}`;
}

/** Penjelasan satu baris kenapa angka kartu tidak boleh dipercaya penuh. */
export function staleNotice(profile: ProfileSnapshot, now: number): string | null {
	if (quotaState(profile, now) !== 'basi' || profile.lastSeenAt === null) return null;
	return `Belum check-in ${dataAge(profile.lastSeenAt, now)} (lebih dari 24 jam); angka di kartu ini mungkin sudah berubah.`;
}
