import { normalizeInstanceUrl } from './instance-url.js';

/**
 * Shell pemilih instance untuk aplikasi native Tauri 2 (desktop
 * Windows/macOS/Linux + Android/iOS). Server Musang tetap di instance
 * self-hosted pengguna; shell statis ini (frontendDist Tauri, origin lokal
 * tauri://localhost / http://tauri.localhost) hanya menyimpan URL instance
 * di localStorage origin lokal itu, lalu menavigasi WebView ke sana.
 * Login/cookie ditangani instance seperti di browser biasa.
 *
 * KEAMANAN NAVIGASI REMOTE: navigasi memakai window.location biasa ke URL
 * yang diketik & dikonfirmasi pengguna sendiri. Origin remote TIDAK
 * mendapat bridge native: capabilities Tauri (apps/native/src-tauri/capabilities/)
 * hanya berlaku untuk window lokal dan tidak mendaftarkan `remote.urls`,
 * jadi halaman instance tidak bisa memanggil IPC/perintah Rust apa pun.
 * Jangan pernah menambahkan remote URL ke capabilities. Skema dibatasi
 * https (http hanya localhost/LAN dengan peringatan) oleh
 * normalizeInstanceUrl di instance-url.js.
 *
 * Ganti instance: tombol saat layar "Membuka…" tampil, menu native
 * "Instance" (desktop), tombol Back (Android/desktop — navigasi memakai
 * location.assign yang menambah riwayat), atau hapus data aplikasi.
 */
const KUNCI = 'musang.instanceUrl';
const elMembuka = document.querySelector('#membuka');
const elForm = document.querySelector('#form');
const elHost = document.querySelector('#host-tersimpan');
const elUrl = document.querySelector('#url');
const elGalat = document.querySelector('#galat');
const elPeringatan = document.querySelector('#peringatan');
const elSimpan = document.querySelector('#simpan');
const elTetapBuka = document.querySelector('#tetap-buka');

let timerBuka = null;
let urlMenungguKonfirmasi = null;

function tampilkanForm(prefill = '') {
	clearTimeout(timerBuka);
	elMembuka.hidden = true;
	elForm.hidden = false;
	if (prefill) elUrl.value = prefill;
	elUrl.focus();
}

function bukaInstance(url) {
	localStorage.setItem(KUNCI, url);
	window.location.assign(url);
}

function jadwalkanBuka(url) {
	elForm.hidden = true;
	elMembuka.hidden = false;
	elHost.textContent = new URL(url).host;
	// Jeda singkat supaya pengguna sempat menekan "Ganti instance".
	timerBuka = setTimeout(() => window.location.assign(url), 1200);
}

function tampilkanGalat(pesan) {
	elGalat.textContent = pesan;
	elGalat.hidden = false;
}

/** Cek jangkauan tanpa membaca isi respons (CORS instance tidak dibuka). */
async function terjangkau(url) {
	try {
		await fetch(`${url}/healthz`, {
			mode: 'no-cors',
			signal: AbortSignal.timeout(6000)
		});
		return true;
	} catch {
		return false;
	}
}

elForm.addEventListener('submit', async (event) => {
	event.preventDefault();
	elGalat.hidden = true;
	elPeringatan.hidden = true;
	elTetapBuka.hidden = true;
	urlMenungguKonfirmasi = null;

	let hasil;
	try {
		hasil = normalizeInstanceUrl(elUrl.value);
	} catch (error) {
		tampilkanGalat(error.message);
		return;
	}
	if (hasil.insecure) {
		elPeringatan.textContent =
			'Peringatan: HTTP tanpa enkripsi — login dan cookie bisa disadap di jaringan. Pakai HTTPS bila instance bisa diakses publik.';
		elPeringatan.hidden = false;
	}

	elSimpan.disabled = true;
	elSimpan.textContent = 'Memeriksa instance…';
	const ok = await terjangkau(hasil.url);
	elSimpan.disabled = false;
	elSimpan.textContent = 'Simpan & buka';

	if (!ok) {
		urlMenungguKonfirmasi = hasil.url;
		tampilkanGalat(
			`Instance ${hasil.host} tidak terjangkau dari perangkat ini. Periksa URL, VPN/Tailscale, dan apakah server Musang berjalan.`
		);
		elTetapBuka.hidden = false;
		return;
	}
	bukaInstance(hasil.url);
});

elTetapBuka.addEventListener('click', () => {
	if (urlMenungguKonfirmasi) bukaInstance(urlMenungguKonfirmasi);
});

document.querySelector('#ganti').addEventListener('click', () => {
	tampilkanForm(localStorage.getItem(KUNCI) ?? '');
});

const tersimpan = localStorage.getItem(KUNCI);
if (tersimpan) {
	try {
		jadwalkanBuka(normalizeInstanceUrl(tersimpan).url);
	} catch {
		localStorage.removeItem(KUNCI);
		tampilkanForm();
	}
} else {
	tampilkanForm();
}
