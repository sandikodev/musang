# ADR 0009 — Kamar akun terisolasi di perangkat + login pemilik sederhana

Status: diterima (31 Desember 2026).

## Konteks

Pemilik ingin pengalaman seperti Antigravity Manager: menambah akun
dilakukan dari dalam Musang, tiap akun Muse punya "kamar" sendiri, dan
masuk ke Musang sendiri cukup login sederhana. Antigravity Manager
mencapai itu lewat OAuth Google yang memberi token untuk dipegang
aplikasi dan diputar proxy. Untuk muse.ai tidak ada OAuth publik
setara; jalur resmi model adalah Meta Model API key pay-as-you-go
(ADR 0008). Memegang cookie/sesi langganan di server dan memutarnya
jadi proxy adalah pooling kredensial yang ditolak ADR 0002/0005/0008.

ADR ini memperbarui batas switch pada ADR 0005 secara eksplisit: switch
tidak lagi hanya "buka muse.ai di Custom Tab", melainkan kamar profil
WebView di aplikasi native — dengan batas kustodi yang sama.

## Keputusan

### 1. Kamar akun tinggal di perangkat

- Menambah kamar dilakukan dari shell native Musang: label (email/nama
  pilihan pengguna, tanpa kata sandi) + id profil acak 16 byte, disimpan
  lokal di perangkat.
- Membuka kamar membuka muse.ai di WebView profil kamar itu; pengguna
  login sendiri di sana. Pindah kamar = pindah akun.
- Server Musang **tidak pernah** menerima, menyimpan, atau mengirim
  kata sandi, cookie, sesi, atau fingerprint akun Muse. Tidak ada
  ekstraksi cookie, anti-detect/fingerprint spoofing, scraping otomatis
  kuota, atau proxy langganan. Kuota tetap dilaporkan lewat pairing
  check-in/manual (ADR 0002).
- Perintah native kamar (`open_room`, `remove_room`,
  `room_isolation_info`) hanya bisa dipanggil origin lokal shell;
  capabilities Tauri tetap tanpa `remote.urls`, jadi muse.ai dan
  instance remote tidak punya bridge native. Tidak ada perintah pembaca
  cookie.
- Menghapus kamar menghapus profil/direktori data kamar itu sejauh
  platform mendukung.

### 2. Isolasi per platform — jujur, tidak diklaim lebih

- **Windows/macOS/iOS**: `profile_identifier` Tauri 2.13 — profil
  WebView2 bernama / `WKWebsiteDataStore` terpisah per kamar;
  `remove_profile` menghapusnya.
- **Linux**: `profile_identifier` tidak didukung; kamar memakai
  `data_directory` WebKitGTK terpisah per kamar, dihapus saat kamar
  dihapus.
- **Android**: kamar hidup di Activity WebView tersendiri
  (`apps/native/android-rooms/`, disalin ke proyek `gen/` oleh
  `tools/check/patch-android-rooms.ts` setelah `tauri android init`),
  bukan di WebView utama Tauri — profil AndroidX WebKit
  (`WebViewCompat.setProfile`, fitur `MULTI_PROFILE`) wajib dipasang
  sebelum WebView memuat apa pun, dan WebView utama sudah memuat
  shell. Jembatan Rust↔Kotlin adalah plugin mobile Tauri `rooms`
  (`RoomPlugin`): buka kamar, hapus profil (`ProfileStore.deleteProfile`),
  dan laporkan dukungan `MULTI_PROFILE` perangkat. Bila WebView sistem
  perangkat tidak mendukung `MULTI_PROFILE`, kamar jatuh ke sesi
  bersama dan UI menyatakan itu apa adanya; dukungan ditentukan
  runtime dari versi WebView sistem, bukan versi OS. Isolasi Android
  karena itu nyata di perangkat yang mendukung, tetapi tetap tidak
  diklaim terbukti sebelum diuji di perangkat fisik.

### 3. Login Musang sederhana single-owner

- Email + kata sandi adalah jalur utama halaman login; passkey dan
  TOTP adalah opsi sekunder di halaman keamanan/login.
- First-run: bila belum ada user, `/setup` membuat pemilik
  (nama/email/kata sandi pilihan sendiri) lalu tertutup permanen.
  Tidak ada kata sandi default bersama di kode.
- `SETUP_TOKEN` menjadi hardening opsional: bila env diset, `/setup`
  mewajibkannya; bila tidak, setup hanya terbuka saat nol user.
  Instance yang terekspos internet sebelum pemilik dibuat sebaiknya
  tetap memasang `SETUP_TOKEN`.
- Pengguna berikutnya tetap hanya lewat undangan (invite-only tidak
  berubah). Ganti kata sandi tersedia di halaman keamanan dan
  mengeluarkan sesi lain.

## Konsekuensi

- Pengalaman tambah/pindah akun terasa seperti manager akun, tanpa
  kustodi kredensial di server dan tanpa melanggar batas ADR 0008.
- Di Android, kamar berarti sesi terpisah hanya di perangkat yang
  WebView sistemnya mendukung `MULTI_PROFILE`; perangkat lain jatuh
  ke sesi bersama yang dinyatakan di UI, bukan disembunyikan. Build
  Android wajib menjalankan patch kamar setelah `tauri android init`
  (workflow trial-build melakukannya); tanpa patch itu plugin `rooms`
  tidak terdaftar dan kamar Android gagal dibuka.
- AGENTS.md invariant setup diperbarui mengikuti keputusan ini.
