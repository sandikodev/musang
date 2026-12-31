# Arsitektur Musang Online — ringkasan Bahasa Indonesia

Dokumen ini ringkasan yang jelas dari [`architecture.md`](architecture.md)
(versi Inggris lengkap, untuk kontributor internasional) dan keputusan yang
diusulkan di [ADR 0005](adr/0005-apk-switcher-agent-bridge.md).

> **Status: usulan hasil riset, belum diimplementasikan.** Ditulis
> 31 Desember 2026. Semua sumber diakses 31 Desember 2026 dan tercantum di
> bagian bawah `architecture.md`. Belum ada kode fitur yang diubah.

## Kesimpulan singkat

1. **APK Android: pakai Capacitor** (klien statis SvelteKit di dalam shell
   native, terhubung ke server Musang pilihan pengguna). Cadangan/interim:
   TWA atau PWA yang sudah ada. Tauri 2 belum sekarang.
2. **Switch akun Muse: bisa sebagian, dengan jujur.** Musang bisa mengganti
   _konteks profil_ di dalam aplikasi dan membuka muse.ai di Custom Tab
   browser. Musang **tidak** mengganti sesi login muse.ai, karena itu
   butuh menyimpan/menyuntikkan cookie sesi — dan proyek ini menolak
   menyimpan password/cookie akun Muse dalam bentuk apa pun.
3. **Agent bridge: bisa penuh.** Kotak pesan (mailbox) + serah-terima tugas
   (task handoff) antar-profil, memakai token pairing bertanda tangan HMAC
   yang sudah ada, diperluas scope-nya. Akun saling berkoordinasi lewat
   Musang; eksekusi tetap di akun masing-masing.
4. **Release APK hanya manual.** Workflow GitHub Actions hanya
   `workflow_dispatch`, dijalankan atas permintaan eksplisit pemilik.
   Tidak ada trigger push/tag/jadwal.

## Kenapa Capacitor, bukan yang lain

Musang saat ini aplikasi server-rendered (SvelteKit 3 + adapter-bun).
Capacitor dan Tauri tidak menjalankan server SvelteKit di dalam APK; keduanya
memuat file statis di WebView. Jadi APK shell berarti **klien statis
terpisah** (adapter-static, mode SPA) yang bicara ke server lewat JSON API
dengan token bearer Better Auth. Itu refactor nyata, bukan sekadar membungkus.

| Pilihan              | Kelebihan                                                                                                                                                                  | Kekurangan                                                                                                             | Putusan                                      |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| **Capacitor**        | Satu APK untuk semua instance self-hosted (pengguna isi URL server); plugin matang: Custom Tab, push FCM, secure storage Keystore, biometrik, deep link; iOS mungkin nanti | CLI resmi butuh Node.js 22+ (pengecualian terbatas, lihat bawah); refactor klien statis; passkey di WebView sulit      | **Utama**                                    |
| **TWA / Bubblewrap** | Hampir nol refactor; passkey & Web Push persis seperti Chrome; APK sangat kecil (<1–2 MB)                                                                                  | Satu APK terikat satu domain (`assetlinks.json`); tiap self-hoster harus build sendiri; tanpa fitur native             | Cadangan / langkah awal untuk domain pemilik |
| **Tauri 2 mobile**   | APK kecil (~3–10 MB); CLI Rust sehingga Node tidak masuk; frontend tetap Bun                                                                                               | FCM, passkey, secure storage harus bikin sendiri (Kotlin/Rust); matriks Rust+NDK+Gradle paling berat dirawat sendirian | Belum sekarang                               |
| **PWA saja**         | Sudah jalan; murni Bun/Biome; passkey & Web Push beres                                                                                                                     | Bukan APK; tanpa biometrik/secure storage native; push kurang andal di sebagian HP                                     | Tetap dipertahankan                          |

Hal penting yang sering terlewat:

- **Jangan pakai Capacitor `server.url`** untuk memuat situs remote di
  WebView: maintainer Capacitor sendiri menyebutnya tidak untuk produksi,
  dan origin remote yang diizinkan navigasi mendapat akses bridge native.
  Untuk aplikasi self-hosted, itu berarti server sembarang bisa mengakses
  plugin native. Aset harus dibundel; server hanya dihubungi lewat API.
- **FCM tidak gratis untuk OSS self-hosted.** `google-services.json` di APK
  resmi terikat project Firebase pemilik, dan server self-hosted tidak bisa
  mengirim push ke project itu tanpa kredensial service account pemilik —
  yang tidak boleh dibagikan. Jadi **Web Push (VAPID) tetap kanal utama**;
  FCM hanya opsional untuk instance pemilik atau build sendiri. Isi pesan
  bridge tidak pernah ikut di payload push.
- **Passkey di APK itu proyek tersendiri.** WebView Android mematikan
  WebAuthn secara bawaan; mengaktifkannya hanya berlaku untuk domain yang
  terhubung via Digital Asset Links, dan jalur kokohnya adalah plugin
  jembatan Credential Manager + `assetlinks.json` di tiap domain server.
  Fase awal APK: password + TOTP; passkey tetap bisa di PWA/browser.
- **Pengecualian Node yang sempit dan tertulis:** paket Capacitor dipasang
  dan dikunci dengan Bun (`bun.lock` tetap satu-satunya lockfile, Biome
  tetap satu-satunya formatter/linter), tetapi CLI Capacitor resmi
  mensyaratkan Node.js 22+, jadi langkah `cap sync` hanya berjalan di
  workflow release manual / mesin pemilik — tidak pernah di runtime, build
  aplikasi, atau quality gate CI. Kalau pengecualian ini pun tidak
  diterima, jawabannya TWA/PWA, bukan Tauri.
- **Distribusi:** GitHub Release (sideload APK bertanda tangan + checksum
  SHA-256) lebih dulu. Play Store nanti bila mau: AAB, Play App Signing,
  target API 36+, akun personal baru wajib closed test 12 tester selama
  14 hari, dan listing harus jujur "butuh server Musang sendiri".

## Switch akun: model berlapis yang realistis

muse.ai tidak menyediakan API publik untuk kuota, kontrol sesi, atau
kirim pesan sebagai akun. Alat switcher yang ada (muse-switcher, MuseMux,
MultiMuse/muse-multi, Ruang Muse) semuanya memegang sesi login tiap akun di
container WebView terisolasi — UX-nya memang enak (sekali ketuk langsung
masuk chat akun lain, kuota terbaca, broadcast ke banyak akun), tetapi
aplikasinya menjadi brankas cookie sesi hidup untuk semua akun, dan fitur
otomatisnya (baca kuota dari UI, broadcast, auto-approve, proxy per akun,
rotasi pool) berhadapan dengan ketentuan Meta soal akses otomatis dan
penghindaran batas. Musang mengambil sudut sebaliknya: **switching lebih
sederhana, nol kustodi kredensial.**

Yang dibangun Musang:

- **(a) Switcher profil di dalam Musang** — ketuk profil, seluruh layar
  (dashboard, alert, inbox bridge) berganti konteks ke akun itu; urutan
  siap-pakai/kuota terbanyak.
- **(b) Token pairing per akun** — tiap akun melapor kuota/status sendiri,
  bertanda tangan HMAC, bisa dicabut, database hanya menyimpan hash.
- **(c) Buka muse.ai di Custom Tab/browser** — sesi login milik browser,
  Musang tidak pernah melihatnya. Kalau browser sedang login akun lain,
  UI harus mengatakannya apa adanya, bukan pura-pura sudah switch.
- **(d) Check-in kuota dari tiap akun** — data segar tanpa membuka
  muse.ai; data basi ditampilkan sebagai basi, tidak dikarang.
- **(e) Bridge mailbox** — koordinasi antar-akun di dalam Musang (di bawah).

Yang **tidak bisa** tanpa API resmi / tanpa memegang sesi: mengganti login
muse.ai dari dalam aplikasi, membaca kuota otomatis tanpa kerja sama sisi
akun, mengirim pesan _sebagai_ akun lain atau mengendalikan chat-nya.

## Agent bridge: mailbox + handoff

Prinsipnya: profil adalah identitas; token pairing diperluas scope
(`bridge:read`, `bridge:write`, `tasks:write`) dan diterbitkan terpisah dari
token check-in lama. Server adalah kotak pos store-and-forward — penerima
polling lalu ack; tidak ada yang mengendalikan Muse akun lain. Izin kirim
mengikuti graf watch yang sudah ada. **Isi pesan dari agen lain adalah data
tidak tepercaya**: diberi label asal-usul, tidak pernah dieksekusi otomatis,
tindakan berdampak butuh persetujuan manusia penerima.

- **Mailbox per profil:** pesan sender → recipient per thread, status
  `queued → delivered → acked → read`, ada kedaluwarsa, idempotency-key
  anti dobel, lease klaim anti proses ganda.
- **Presence/heartbeat:** status siap/sibuk/tidur + tugas saat ini, diperbarui
  check-in dan polling bridge; tanpa heartbeat = ditampilkan basi.
- **Task handoff:** tugas dengan siklus `submitted → accepted → working →
  input_required → completed/failed/cancelled/expired`, hasil berupa
  teks/JSON, jejak audit lengkap.
- **Keamanan:** HTTPS + tanda tangan HMAC (jendela 5 menit, nonce
  anti-replay) sama seperti check-in; rate limit; batas ukuran; token dicabut
  = akses bridge mati seketika. Isi pesan tersimpan di SQLite server
  (operator server bisa membacanya — dinyatakan terang-terangan; enkripsi
  ujung-ke-ujung per profil adalah fase lanjutan opsional).
- **MCP/A2A:** bentuknya terinspirasi A2A (capabilities mirip Agent Card,
  pemisahan message/task/artifact, siklus status tugas) dan MCP adalah
  jalur tumbuh yang masuk akal (server MCP di depan bridge). **Tidak ada
  klaim kompatibel MCP/A2A di v1.**

Skema tabel usulan, daftar endpoint, dan diagram sequence ada di
`architecture.md` bagian 3.

## Roadmap fase

| Fase                   | Isi                                                                                                                                                                                                                                         | Selesai bila                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **A — APK shell**      | Klien statis + JSON API + bearer auth; pemilih URL server; token di Keystore + kunci biometrik; buka muse.ai via Custom Tab; workflow release manual; APK sideload di GitHub Release. Opsional A0: TWA domain pemilik untuk uji permintaan. | Pemilik pasang APK dari GitHub Release, sambung ke server sendiri, 24 profil terlihat, Web Push masuk. |
| **B — Switcher UX**    | Konteks profil aktif di semua layar; urutan siap/kuota; tombol buka Muse yang jujur soal sesi browser.                                                                                                                                      | Ganti profil sekali ketuk; tidak ada tulisan yang menyiratkan switch sesi muse.ai.                     |
| **C — Bridge mailbox** | Scope token; presence; pesan + polling/klaim/ack; otorisasi graf watch; audit; inbox per profil.                                                                                                                                            | Dua profil bertukar pesan bertanda tangan; uji replay/idempotency lulus.                               |
| **D — Task handoff**   | Siklus tugas + event; hasil; deadline/kedaluwarsa; push wake-up; gerbang persetujuan manusia.                                                                                                                                               | A delegasi ke B, B minta input, selesai, A ack hasil — tanpa otomasi muse.ai.                          |
| Nanti (izin terpisah)  | Passkey APK; FCM; Play Store; iOS; E2EE bridge; MCP di depan bridge.                                                                                                                                                                        | ADR per item.                                                                                          |

## CI/CD release: manual saja

- Workflow release hanya `workflow_dispatch`, dengan input versi, channel
  (`sideload`/`play`), dan prerelease. Tanpa trigger push, tag, atau jadwal.
  CI quality gate yang ada tidak diubah dan tidak boleh ketambahan job release.
- Signing dari GitHub Secrets saja (`ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`),
  didekode ke file sementara di luar repo dan dihapus selalu. Keystore tidak
  pernah di-commit; kehilangan keystore = pengguna sideload tidak bisa update
  di tempat, jadi wajib backup offline.
- `versionName` dari input, `versionCode` selalu naik. Ada mode dry-run
  untuk menguji signing tanpa menerbitkan.

## Keputusan yang butuh persetujuan pemilik

1. Capacitor (utama) vs TWA-saja vs Tauri — termasuk menerima pengecualian
   Node yang terbatas di workflow release.
2. Distribusi GitHub Release dulu (disarankan) vs Play Store sekarang.
3. FCM: buat project Firebase untuk build resmi, atau Web Push saja.
4. Passkey APK di Fase A, atau password+TOTP dulu (disarankan).
5. Otorisasi bridge: hanya graf watch (disarankan) vs semua profil.
6. E2EE bridge nanti vs mailbox terbaca operator (terdokumentasi) di v1.
7. `applicationId` Android, kustodi/backup signing key, siapa boleh
   menjalankan workflow release manual.
8. Konfirmasi switcher pemegang sesi tetap ditolak; membalikkannya mengubah
   identitas dan profil risiko proyek dan butuh ADR sendiri.
