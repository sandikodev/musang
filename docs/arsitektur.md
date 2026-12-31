# Arsitektur Musang Online — ringkasan Bahasa Indonesia

Dokumen ini ringkasan yang jelas dari [`architecture.md`](architecture.md)
(versi Inggris lengkap, untuk kontributor internasional),
[ADR 0005](adr/0005-apk-switcher-agent-bridge.md), dan
[ADR 0006](adr/0006-tauri-2-desktop-mobile.md). Panduan build native:
[`native-builds.id.md`](native-builds.id.md).

> **Status: shell native Tauri 2 terimplementasi; switcher/bridge masih
> usulan.** Ditulis 31 Desember 2026; sumber diakses tanggal yang sama dan
> tercantum di bagian bawah `architecture.md`. ADR 0005 diterima dengan
> perubahan: bagian native-nya digantikan ADR 0006 (Tauri 2 menggantikan
> Capacitor) atas keputusan pemilik 31 Desember 2026.

## Kesimpulan singkat

1. **Aplikasi native: Tauri 2** untuk desktop Windows/macOS/Linux
   (AppImage untuk Arch/Debian/Ubuntu) sekaligus Android/iOS dari satu
   codebase — shell pemilih instance (`native-shell/`) yang membuka
   instance Musang self-hosted pilihan pengguna, identifier permanen
   `dev.sandiko.musang`. Capacitor (usulan awal ADR 0005) diganti karena
   tidak punya jalur desktop. PWA tetap dipertahankan.
2. **Switch akun Muse: bisa sebagian, dengan jujur.** Musang bisa mengganti
   _konteks profil_ di dalam aplikasi dan membuka muse.ai di Custom Tab
   browser. Musang **tidak** mengganti sesi login muse.ai, karena itu
   butuh menyimpan/menyuntikkan cookie sesi — dan proyek ini menolak
   menyimpan password/cookie akun Muse dalam bentuk apa pun.
3. **Agent bridge: bisa penuh.** Kotak pesan (mailbox) + serah-terima tugas
   (task handoff) antar-profil, memakai token pairing bertanda tangan HMAC
   yang sudah ada, diperluas scope-nya. Akun saling berkoordinasi lewat
   Musang; eksekusi tetap di akun masing-masing.
4. **Trial build hanya manual, artifact saja.** Workflow
   `trial-build.yml` hanya `workflow_dispatch` atas permintaan eksplisit
   pemilik, tanpa trigger push/tag/jadwal, tanpa tag/GitHub
   Release/publish. Release resmi hanya atas permintaan eksplisit pemilik
   sebagai keputusan terpisah.

## Kenapa Tauri 2, bukan yang lain

Musang saat ini aplikasi server-rendered (SvelteKit 3 + adapter-bun).
Shell native tidak menjalankan server SvelteKit di dalam aplikasi; yang
dibundel adalah halaman statis pemilih instance (`native-shell/` sebagai
`frontendDist` Tauri), lalu WebView membuka instance pilihan pengguna.
Capabilities hanya `core:default` untuk window lokal **tanpa
`remote.urls`**, jadi halaman instance remote tidak mendapat akses
IPC/bridge native. Klien statis penuh + JSON API + bearer auth adalah
pekerjaan lanjutan, belum dikerjakan.

Riset awal (31 Desember 2026) merekomendasikan Capacitor untuk APK
Android saja; pemilik lalu mewajibkan desktop + mobile satu codebase
sehingga putusannya berbalik ke Tauri 2 (ADR 0006). Perbandingan
historisnya:

| Pilihan              | Kelebihan                                                                                                                                                      | Kekurangan                                                                                                 | Putusan                                      |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| **Tauri 2**          | Desktop Windows/macOS/Linux + Android/iOS satu codebase; CLI biner Rust via Bun (tanpa Node); bundle kecil; siapa pun bisa trial-build/kontribusi per platform | Matriks Rust+NDK/Gradle+Xcode paling berat dirawat; FCM/passkey/secure storage sebagian bikin sendiri      | **Dipakai**                                  |
| **Capacitor**        | Satu APK untuk semua instance self-hosted; plugin matang: Custom Tab, push FCM, secure storage Keystore, biometrik, deep link                                  | Tanpa jalur desktop; CLI resmi butuh Node.js 22+ (pengecualian konvensi)                                   | Diganti Tauri (historis)                     |
| **TWA / Bubblewrap** | Hampir nol refactor; passkey & Web Push persis seperti Chrome; APK sangat kecil (<1–2 MB)                                                                      | Satu APK terikat satu domain (`assetlinks.json`); tiap self-hoster harus build sendiri; tanpa fitur native | Cadangan / langkah awal untuk domain pemilik |
| **PWA saja**         | Sudah jalan; murni Bun/Biome; passkey & Web Push beres                                                                                                         | Bukan aplikasi native; tanpa biometrik/secure storage native; push kurang andal di sebagian HP             | Tetap dipertahankan                          |

Hal penting yang sering terlewat:

- **Jangan beri origin remote akses bridge native.** Pola historis
  Capacitor `server.url` + navigasi remote yang diizinkan memberi server
  sembarang akses plugin native. Shell Tauri kita membundel pemilih
  instance saja dan tidak mendeklarasikan `remote.urls`.
- **FCM tidak gratis untuk OSS self-hosted.** `google-services.json` di APK
  resmi terikat project Firebase pemilik, dan server self-hosted tidak bisa
  mengirim push ke project itu tanpa kredensial service account pemilik —
  yang tidak boleh dibagikan. Jadi **Web Push (VAPID) tetap kanal utama**;
  FCM hanya opsional untuk instance pemilik atau build sendiri. Isi pesan
  bridge tidak pernah ikut di payload push.
- **Passkey di aplikasi native itu proyek tersendiri.** WebView Android
  mematikan WebAuthn secara bawaan; jalur kokohnya plugin jembatan
  Credential Manager + `assetlinks.json` di tiap domain server. Shell saat
  ini login di instance-nya sendiri (password + TOTP); passkey tetap bisa
  di PWA/browser.
- **Konvensi bersih utuh:** Bun satu-satunya runtime/package manager/
  script runner, Biome satu-satunya formatter/linter, CLI Tauri dijalankan
  `bun x --bun tauri …`. Rust adalah toolchain native tambahan yang
  disadari; tidak ada Node.js di jalur mana pun.
- **Distribusi:** belum ada unduhan resmi. Trial build menghasilkan
  artifact uji unsigned/ad-hoc (batasnya per platform di
  `native-builds.id.md`); release bertanda tangan + store hanya atas
  keputusan eksplisit pemilik.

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

| Fase                           | Isi                                                                                                                                                                                                                                                                                                                       | Selesai bila                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A — Shell native (selesai)** | Shell Tauri 2 Windows/macOS/Linux/Android/iOS + pemilih instance terbundel; capabilities `core:default` tanpa `remote.urls`; identifier `dev.sandiko.musang`; workflow trial-build manual (artifact saja). Lanjutan di A: klien statis + JSON API + bearer auth; token Keystore + biometrik; buka muse.ai via Custom Tab. | Artifact trial kelima platform ter-build dari satu run manual; shell tersambung ke instance self-hosted. Release resmi bertanda tangan hanya atas permintaan eksplisit pemilik. |
| **B — Switcher UX**            | Konteks profil aktif di semua layar; urutan siap/kuota; tombol buka Muse yang jujur soal sesi browser.                                                                                                                                                                                                                    | Ganti profil sekali ketuk; tidak ada tulisan yang menyiratkan switch sesi muse.ai.                                                                                              |
| **C — Bridge mailbox**         | Scope token; presence; pesan + polling/klaim/ack; otorisasi graf watch; audit; inbox per profil.                                                                                                                                                                                                                          | Dua profil bertukar pesan bertanda tangan; uji replay/idempotency lulus.                                                                                                        |
| **D — Task handoff**           | Siklus tugas + event; hasil; deadline/kedaluwarsa; push wake-up; gerbang persetujuan manusia.                                                                                                                                                                                                                             | A delegasi ke B, B minta input, selesai, A ack hasil — tanpa otomasi muse.ai.                                                                                                   |
| Nanti (izin terpisah)          | Passkey native; FCM; Play/App Store; release resmi bertanda tangan; E2EE bridge; MCP di depan bridge.                                                                                                                                                                                                                     | ADR per item.                                                                                                                                                                   |

## CI/CD trial build: manual saja, artifact saja

- Workflow `.github/workflows/trial-build.yml` hanya `workflow_dispatch`
  (pilihan platform `all`/`desktop`/`android`/`ios` + label opsional),
  atas permintaan eksplisit pemilik. Tanpa trigger push/tag/jadwal; CI
  quality gate yang ada tidak diubah dan tidak boleh ketambahan job
  native/release.
- Matriks: Windows NSIS+MSI; macOS universal `.app`+DMG ad-hoc; Linux
  AppImage+deb+rpm; Android APK debug + APK/AAB release unsigned; iOS
  `.app` simulator debug + device unsigned. Proyek `src-tauri/gen/`
  dibuat ulang di CI (`tauri android/ios init --ci`), tidak di-commit.
- Hasilnya hanya artifact (retensi 14 hari), `permissions: contents:
  read`, tanpa secret signing, **tanpa tag/GitHub Release/publish**.
- Release resmi (signing dari GitHub Secrets, tag + Release/store) hanya
  atas permintaan eksplisit pemilik sebagai keputusan terpisah. Nama
  secret yang disiapkan dan batas unsigned per platform ada di
  [`native-builds.md`](native-builds.md).

## Keputusan: sudah dibuat dan yang masih terbuka

Sudah diputuskan pemilik (31 Desember 2026):

1. **Shell native Tauri 2** (desktop + mobile) menggantikan usulan
   Capacitor — ADR 0006; tanpa pengecualian Node.
2. **Identifier `dev.sandiko.musang` permanen**; trial build manual-only
   artifact saja; release resmi hanya atas permintaan eksplisit pemilik.
3. **Switcher pemegang sesi tetap ditolak**; membalikkannya mengubah
   identitas dan profil risiko proyek dan butuh ADR sendiri.

Masih butuh persetujuan pemilik:

4. Distribusi: GitHub Release sideload dulu (disarankan) vs Play/App
   Store sekarang.
5. FCM: buat project Firebase untuk build resmi, atau Web Push saja.
6. Passkey native lebih awal, atau password+TOTP dulu (disarankan).
7. Otorisasi bridge: hanya graf watch (disarankan) vs semua profil.
8. E2EE bridge nanti vs mailbox terbaca operator (terdokumentasi) di v1.
