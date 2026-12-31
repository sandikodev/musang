import { normalizeInstanceUrl } from './instance-url.js';
import { addRoom, KUNCI_KAMAR, markRoomOpened, parseRooms, removeRoom } from './rooms.js';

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

const timerBuka = null;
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
	// Beranda shell: dashboard instance dan kamar akun sama-sama satu
	// ketukan, tidak ada lompat otomatis yang menyembunyikan kamar.
	elForm.hidden = true;
	elMembuka.hidden = false;
	elHost.textContent = new URL(url).host;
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

document.querySelector('#buka-dashboard').addEventListener('click', () => {
	const url = localStorage.getItem(KUNCI);
	if (url) window.location.assign(url);
});

// --- Kamar akun Muse (ADR 0009) ---
// Daftar kamar hanya label + id profil di localStorage origin lokal.
// Membuka/menghapus profil kamar lewat perintah Rust yang hanya bisa
// dipanggil origin lokal ini; muse.ai dan instance remote tidak
// punya bridge native (tanpa remote.urls di capabilities).
const invoke = window.__TAURI__?.core?.invoke;
const elKamarDaftar = document.querySelector('#kamar-daftar');
const elKamarKosong = document.querySelector('#kamar-kosong');
const elKamarForm = document.querySelector('#kamar-form');
const elKamarLabel = document.querySelector('#kamar-label');
const elKamarGalat = document.querySelector('#kamar-galat');
const elKamarIsolasi = document.querySelector('#kamar-isolasi');
let kamar = parseRooms(localStorage.getItem(KUNCI_KAMAR));
let konfirmasiHapusKamar = null;

function simpanKamar() {
	localStorage.setItem(KUNCI_KAMAR, JSON.stringify(kamar));
}

function renderKamar() {
	elKamarKosong.hidden = kamar.length > 0;
	elKamarDaftar.replaceChildren(
		...kamar.map((room) => {
			const li = document.createElement('li');
			const info = document.createElement('span');
			info.textContent = room.lastOpenedAt
				? `${room.label} · pernah dibuka`
				: `${room.label} · belum login`;
			const buka = document.createElement('button');
			buka.type = 'button';
			buka.textContent = 'Buka kamar';
			buka.addEventListener('click', () => bukaKamar(room));
			const hapus = document.createElement('button');
			hapus.type = 'button';
			hapus.className = 'sekunder';
			hapus.textContent = konfirmasiHapusKamar === room.id ? 'Yakin hapus data kamar?' : 'Hapus';
			hapus.addEventListener('click', () => hapusKamar(room));
			li.append(info, buka, hapus);
			return li;
		})
	);
}

async function bukaKamar(room) {
	elKamarGalat.hidden = true;
	try {
		if (invoke) {
			await invoke('open_room', { id: room.id, label: room.label });
		} else {
			window.location.assign('https://muse.ai');
		}
		kamar = markRoomOpened(kamar, room.id);
		simpanKamar();
		renderKamar();
	} catch (error) {
		elKamarGalat.textContent = `Gagal membuka kamar: ${error}`;
		elKamarGalat.hidden = false;
	}
}

async function hapusKamar(room) {
	if (konfirmasiHapusKamar !== room.id) {
		konfirmasiHapusKamar = room.id;
		renderKamar();
		return;
	}
	konfirmasiHapusKamar = null;
	try {
		if (invoke) await invoke('remove_room', { id: room.id });
	} catch {
		// Profil mungkin sudah tidak ada; kamar tetap dihapus dari daftar.
	}
	kamar = removeRoom(kamar, room.id);
	simpanKamar();
	renderKamar();
}

elKamarForm.addEventListener('submit', async (event) => {
	event.preventDefault();
	elKamarGalat.hidden = true;
	try {
		kamar = addRoom(kamar, elKamarLabel.value);
	} catch (error) {
		elKamarGalat.textContent = error.message;
		elKamarGalat.hidden = false;
		return;
	}
	simpanKamar();
	renderKamar();
	const room = kamar[kamar.length - 1];
	elKamarLabel.value = '';
	await bukaKamar(room);
});

renderKamar();
if (invoke) {
	invoke('room_isolation_info')
		.then((info) => {
			elKamarIsolasi.textContent = info;
		})
		.catch(() => {});
} else {
	elKamarIsolasi.textContent =
		'Di luar aplikasi native, kamar hanya membuka muse.ai di browser ini dengan sesi browser yang sama.';
}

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
