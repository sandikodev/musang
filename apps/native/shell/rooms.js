/**
 * Kamar akun Muse di shell native (ADR 0009): daftar kamar lokal saja —
 * label pilihan pengguna + id profil acak. TIDAK ada kata sandi, cookie,
 * atau sesi di sini; sesi login muse.ai tinggal di profil WebView
 * perangkat (terisolasi sejauh platform mendukung, lihat README native).
 * Murni (tanpa DOM) supaya teruji dari rooms.test.ts.
 */

export const KUNCI_KAMAR = 'musang.rooms.v1';
const ID_RE = /^[0-9a-f]{32}$/;

/** @param {string} label */
export function normalizeRoomLabel(label) {
	const bersih = String(label ?? '')
		.trim()
		.replace(/\s+/g, ' ');
	if (!bersih) throw new Error('Isi label kamar, mis. email atau nama akun Muse.');
	if (bersih.length > 80) throw new Error('Label kamar maksimal 80 karakter.');
	return bersih;
}

/** Id profil 16 byte sebagai hex 32 karakter (untuk profile_identifier Tauri). */
export function newRoomId(random = () => crypto.getRandomValues(new Uint8Array(16))) {
	return [...random()].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** @param {string} id */
export function isRoomId(id) {
	return ID_RE.test(String(id ?? ''));
}

/**
 * @param {string | null} raw JSON dari localStorage
 * @returns {{id: string, label: string, lastOpenedAt: number | null}[]}
 */
export function parseRooms(raw) {
	if (!raw) return [];
	try {
		const data = JSON.parse(raw);
		if (!Array.isArray(data)) return [];
		return data
			.filter(
				(r) => r && isRoomId(r.id) && typeof r.label === 'string' && r.label.trim().length > 0
			)
			.map((r) => ({
				id: r.id,
				label: r.label.slice(0, 80),
				lastOpenedAt: typeof r.lastOpenedAt === 'number' ? r.lastOpenedAt : null
			}));
	} catch {
		return [];
	}
}

export function addRoom(rooms, label, id = newRoomId()) {
	const bersih = normalizeRoomLabel(label);
	if (!isRoomId(id)) throw new Error('Id kamar tidak valid.');
	if (rooms.some((r) => r.label.toLowerCase() === bersih.toLowerCase())) {
		throw new Error('Label kamar itu sudah ada.');
	}
	return [...rooms, { id, label: bersih, lastOpenedAt: null }];
}

export function removeRoom(rooms, id) {
	return rooms.filter((r) => r.id !== id);
}

export function markRoomOpened(rooms, id, now = Date.now()) {
	return rooms.map((r) => (r.id === id ? { ...r, lastOpenedAt: now } : r));
}
