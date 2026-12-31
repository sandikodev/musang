/**
 * Normalisasi & validasi URL instance Musang yang dimasukkan pengguna di
 * shell native Tauri. Murni (tanpa DOM) supaya bisa diuji dari instance-url.test.ts di folder yang sama.
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * @param {string} input URL mentah dari pengguna, mis. "musang.contoh.id".
 * @returns {{ url: string, host: string, insecure: boolean }}
 * @throws {Error} pesan berbahasa Indonesia yang siap ditampilkan.
 */
export function normalizeInstanceUrl(input) {
	const raw = String(input ?? '').trim();
	if (!raw) throw new Error('Isi dulu URL instance Musang kamu.');
	if (/\s/.test(raw)) throw new Error('URL tidak boleh mengandung spasi.');

	const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
	let parsed;
	try {
		parsed = new URL(withScheme);
	} catch {
		throw new Error('URL tidak valid. Contoh: https://musang.contoh.id');
	}
	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
		throw new Error('URL harus memakai https:// (atau http:// untuk instance lokal).');
	}
	if (parsed.username || parsed.password) {
		throw new Error('URL tidak boleh mengandung username/password.');
	}
	if (!parsed.hostname) throw new Error('URL tidak punya host. Contoh: https://musang.contoh.id');

	// Instance boleh di subpath reverse proxy; query/fragment dibuang.
	const path = parsed.pathname.replace(/\/+$/, '');
	const url = `${parsed.protocol}//${parsed.host}${path}`;
	const insecure = parsed.protocol === 'http:' && !LOCAL_HOSTS.has(parsed.hostname);
	return { url, host: parsed.host, insecure };
}
