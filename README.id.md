<p align="center">
	<img
		src="packages/brand/assets/banner.png"
		alt="Musang Online — dashboard ramah yang menjaga akun-akun Muse Anda"
		width="100%"
	>
</p>

<p align="center">
	<img src="packages/brand/assets/logo.svg" alt="Logo Musang Online" width="96">
</p>

<h1 align="center">Musang Online — Muse you musti liat, Muse watcher</h1>

<p align="center">
	<strong
		>Pantau kuota banyak akun Muse: satu dashboard mobile-first yang tenang<br>
		untuk semua akun Meta Muse (muse.ai) Anda — pemakaian mingguan,<br>
		token tambahan, hitung mundur reset, dan saling pantau, tanpa kata sandi.</strong
	>
</p>

<p align="center">
	<a href="https://github.com/sandikodev/musang/actions/workflows/ci.yml"
		><img
			src="https://github.com/sandikodev/musang/actions/workflows/ci.yml/badge.svg"
			alt="Status CI"
		></a
	>
	<a href="LICENSE"
		><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Lisensi: MIT"></a
	>
	<a href="https://bun.sh"
		><img src="https://img.shields.io/badge/runtime-Bun%201.4.4-f9f1e1.svg" alt="Bun 1.4.4"></a
	>
	<a href="https://svelte.dev"
		><img
			src="https://img.shields.io/badge/SvelteKit-3%20%2B%20Svelte%205-ff3e00.svg"
			alt="SvelteKit 3 + Svelte 5"
		></a
	>
	<a href="README.md"
		><img
			src="https://img.shields.io/badge/docs-English%20%7C%20Bahasa%20Indonesia-green.svg"
			alt="Dokumentasi Inggris dan Indonesia"
		></a
	>
</p>

<p align="center">
	<img src="packages/brand/assets/demo.gif" alt="Demo singkat dashboard Musang Online" width="720">
</p>

> 🦝 **Kenapa “Musang”?** Musang adalah penjaga malam bermata awas yang
> tetap terjaga saat yang lain tidur. Namanya permainan kata:
> **“Muse you musti liat”** — Muse yang mesti dilihat, karena Muse yang
> tidak dilihat kuotanya habis diam-diam. Jadi si musang tetap online dan
> mengawasi semua Muse Anda: **Muse watcher** sejati. Dokumentasi utama
> berbahasa Inggris ada di [README.md](README.md); antarmuka aplikasi saat
> ini berbahasa Indonesia.

## Cek kuota & sisa token Muse

Mencari **tracker kuota Muse** yang bisa di-host sendiri — persen
pemakaian mingguan, token tambahan, hitung mundur reset mingguan, dan
alert untuk **banyak akun Muse** sekaligus? Itulah Musang Online, tanpa
menyimpan kata sandi atau cookie sesi Muse apa pun.

## Kenapa proyek ini ada

Kalau Anda mengelola banyak akun Muse — pribadi, kerja, satu per proyek
atau per anggota tim — pertanyaannya selalu sama: _akun mana yang kuotanya
masih ada? Kapan reset? Siapa yang sibuk, siapa yang siap, data siapa yang
sudah basi?_ Mengecek satu per satu dari HP itu melelahkan.

Musang Online menaruh semua akun dalam satu layar, terurut dari yang
paling siap, dan membiarkan akun-akun itu saling memantau: kuota menipis,
kritis, atau berhenti melapor akan memicu alert ke orang yang perlu tahu.
Semua itu **tanpa pernah meminta, menerima, atau menyimpan kata sandi
maupun cookie sesi muse.ai** — tiap akun melapor dengan token pairing
bertanda tangan yang bisa dicabut.

<p align="center">
	<img
		src="packages/brand/assets/screenshot-dashboard.png"
		alt="Dashboard Musang Online di HP"
		width="420"
	>
</p>

## Fitur

- 🖥️ **Aplikasi native semua platform** — satu shell Tauri 2 untuk
  Windows, macOS, Linux (AppImage/deb/rpm), Android, dan iOS: masukkan URL
  instance sekali, aplikasi membuka dashboard self-hosted Anda. Trial
  build hanya manual; lihat [Aplikasi native](#aplikasi-native-tauri-2--trial-build).
- 📱 **Dashboard PWA mobile-first** — semua profil terpantau dalam satu
  layar, terurut kesiapan: aman, menipis (≥ 80% terpakai), kritis (≥ 95%),
  atau basi (tidak melapor 24 jam).
- 👀 **Saling pantau** — profil bisa saling mengawasi; alert untuk kuota
  menipis, kuota kritis, dan data basi, dengan akses per profil.
- 🔐 **Login invite-only** — tidak ada registrasi publik. Admin pertama
  dibuat sekali di `/setup`; sisanya masuk lewat undangan sekali pakai
  24 jam. Kata sandi (minimal 12 karakter), **passkey**, dan **TOTP**
  (QR + backup code) via Better Auth.
- 🤝 **Pairing tanpa kata sandi** — tiap profil punya token scope tunggal
  `checkin:write`. Check-in ditandatangani HMAC-SHA256 dengan timestamp,
  nonce anti-replay, dan idempotency key. Token bisa dicabut/dirotasi per
  profil. Lihat [API pairing](docs/README.md#pairing-api--check-in-bertanda-tangan-ringkasan-kontrak).
- 🛠️ **Konsol admin** (`/admin`) — tambah akun cukup tempel daftar email,
  terbitkan/cabut undangan, kelola token pairing dan akses per profil,
  audit log, status kanal alert/outbox/backup. Role ditegakkan di server.
- 🔔 **Alert yang benar-benar sampai** — Web Push per perangkat
  (implementasi WebCrypto sendiri, RFC 8291/8292), fallback opsional
  Telegram dan email webhook. Pengiriman lewat outbox dengan dedupe dan
  retry backoff; subscription mati dibersihkan otomatis.
- 🗄️ **Satu file SQLite kecil** — Drizzle di atas `bun:sqlite` mode WAL,
  backup kontinu ke S3/R2 dengan Litestream, lengkap dengan restore drill.
- 🐳 **Produksi yang membosankan dan aman** — Docker Compose + Caddy
  (HTTPS otomatis); container aplikasi tanpa port publik, read-only,
  non-root, semua capability dibuang, image pihak ketiga dipin tag +
  digest.
- 🧹 **Satu alat untuk tiap pekerjaan** — Bun satu-satunya runtime,
  package manager, script runner, dan test runner; Biome satu-satunya
  formatter/linter. Tanpa Node.js/npm/yarn/pnpm/TSX/JSX/React/ESLint/
  Prettier — ditegakkan `bun run check:forbidden` dan CI.

## Mulai cepat — lokal dengan Bun

Prasyarat hanya satu: [Bun](https://bun.sh) 1.4.4.

```sh
git clone https://github.com/sandikodev/musang.git
cd musang
bun install --frozen-lockfile
cp apps/server/.env.example .env
```

Ubah `.env` untuk lokal: `BETTER_AUTH_URL=http://localhost:3000`,
`DATABASE_PATH=./data/app.db`, dan isi tiga secret wajib
(`BETTER_AUTH_SECRET` dan `PAIRING_MASTER_SECRET` minimal 32 karakter;
`SETUP_TOKEN` minimal 16) dengan nilai acak kuat, misalnya:

```sh
bun -e "console.log(crypto.randomUUID() + crypto.randomUUID())"
bun run db:migrate
bun run --bun build
bun run start          # http://127.0.0.1:3000
```

Buka <http://127.0.0.1:3000/setup>, buat admin pertama dengan `SETUP_TOKEN`.
Setelah itu registrasi publik tertutup selamanya — pengguna baru hanya
lewat undangan. Untuk pengembangan: `bun run dev`. Mau intip dari HP?
`bun run server:preview-tunnel` (preview saja, lihat
[docs/README.md](docs/README.md#preview-lewat-cloudflare-tunnel-ringkasan)).

## Mulai cepat — Docker (self-hosted)

Coba di komputer sendiri dengan satu perintah (cukup Docker — secret dibuat
otomatis, aplikasi hanya di localhost, migrasi jalan saat start):

```sh
git clone https://github.com/sandikodev/musang.git
cd musang
sh deploy/buat-secret.sh && docker compose --env-file .env -f deploy/compose.quickstart.yaml up --build
```

Buka <http://localhost:3000/setup> dan tempel `SETUP_TOKEN` dari `.env`
yang terbuat. Quickstart ini untuk mencoba — tanpa HTTPS, sweep, backup.

Untuk produksi di VPS kecil dengan domain yang mengarah ke sana:

```sh
cp apps/server/.env.example .env   # isi DOMAIN, BETTER_AUTH_URL, dan tiga secret
docker compose up -d --build
```

Lalu buka `https://domain-anda.example.com/setup`. Panduan VPS langkah demi
langkah untuk non-DevOps (bootstrap, pembuatan secret di server,
deploy/rollback, restore drill) ada di
[deploy/README.md](deploy/README.md) dan [runbook](deploy/README.md#runbook-operasi).
Secret selalu dibuat dan dimasukkan langsung di server, tidak pernah lewat
chat atau ter-commit.

## Menambah akun dan mengundang orang, satu per satu

Ada dua daftar berbeda, dan memisahkannya adalah inti model keamanannya:

1. **Profil terpantau** — akun Muse yang diawasi. Admin menambahkannya di
   `/admin` dengan menempel daftar email, atau via CLI:
   `bun run server:add-account alice@example.com bob@example.com`. Profil hanya
   label + data kuota/status; **tidak menyimpan kredensial apa pun**.
2. **Pengguna dashboard** — manusia yang login di sini. Tiap orang diundang
   sendiri-sendiri di `/admin` (email + role `admin`/`member`/`viewer`).
   Tautan sekali pakai tampil sekali, kedaluwarsa 24 jam, hanya berlaku
   untuk email itu, dan bisa dicabut. Penerima membuka tautan, membuat kata
   sandi, lalu bisa menambah passkey dan TOTP di `/keamanan`. CLI:
   `bun run server:invite alice@example.com member`. Mengundang satu tim?
   Tempel daftar email di kotak undangan massal `/admin` — satu tautan
   sekali pakai per orang, duplikat dan pengguna lama dilewati otomatis.

Agar akun bisa melapor kuotanya sendiri, terbitkan token pairing di
`/admin` (atau `bun run server:token-create alice@example.com`). Token tampil
sekali; dashboard hanya menyimpan hash-nya. Cabut kapan pun:
`bun run server:token-revoke alice@example.com`.

## Model keamanan: pairing tanpa kata sandi

- **Tanpa kredensial muse.ai, selamanya.** Aplikasi tidak pernah menerima,
  menyimpan, atau mengirim kata sandi/cookie sesi akun terpantau. Tidak ada
  kolomnya, dan aturan kontribusi melarang menambahkannya.
- **Check-in bertanda tangan dan berscope sempit.** Token tiap profil
  (`pk_<id>_<secret>`) hanya bisa `POST /api/checkin`, dengan tanda tangan
  HMAC-SHA256 atas `timestamp.nonce.idempotency-key.body`, jendela segar
  5 menit, nonce sekali pakai (replay → `409`), dan idempotency key.
- **Hash saat disimpan.** Database hanya menyimpan hash SHA-256 secret
  pairing; secret diturunkan dari master secret di server. Database bocor
  saja tidak cukup untuk memalsukan check-in. Rotasi master secret berarti
  rotasi semua token.
- **Auth invite-only.** Better Auth + passkey (terikat domain Anda) + TOTP;
  admin pertama butuh setup token; undangan sekali pakai, kedaluwarsa,
  terikat email, bisa dicabut.
- **Dampak bocor kecil.** Container aplikasi tanpa port publik, filesystem
  read-only, non-root, `cap_drop: [ALL]`, batas resource. Caddy menambah
  HSTS dkk. dan membatasi body 1 MB. Secret di `.env` izin `600` di server;
  UI dan log tidak pernah mencetaknya.

Detail: [docs/README.md](docs/README.md#pairing-api--check-in-bertanda-tangan-ringkasan-kontrak),
[SECURITY.md](SECURITY.md),
[ADR pairing](docs/adr/0002-pairing-tanpa-kredensial.md).

## Arsitektur ringkas

```text
Internet ──► Caddy (HTTPS otomatis) ──► aplikasi SvelteKit di Bun ──► SQLite (WAL)
                                              │                            │
                          sidecar sweep (1/menit)┘                         └─► Litestream ──► S3/R2
                          alert + outbox ──► Web Push / Telegram / email webhook
```

SvelteKit 3 + Svelte 5 (runes) + TypeScript strict, Tailwind CSS v4,
Valibot di semua boundary, Better Auth (invite-only, passkey + TOTP),
Drizzle di atas `bun:sqlite`. Route tipis memanggil use-case application;
domain (`packages/core`, `@musang/core`: aturan kuota, alert, HMAC pairing,
kontrak persona/mailbox) murni dan teruji; arah
dependensi ditegakkan dependency-cruiser. Waktu disimpan epoch ms UTC,
ditampilkan Asia/Jakarta. Shell native ada di `apps/native/src-tauri/` (inti Rust,
identifier `dev.sandiko.musang`) dengan halaman pemilih instance terbundel
di `apps/native/shell/`; proyek Android/Apple hasil generate (`apps/native/src-tauri/gen/`)
tidak di-commit dan dibuat ulang tiap build. Halaman instance remote tidak
mendapat akses bridge native (capabilities hanya `core:default`, tanpa
`remote.urls`). Repo ini monorepo Bun workspaces: `apps/server` (aplikasi
ini), `apps/native` (shell Tauri), `packages/core` (domain murni),
`packages/brand` (aset + token desain),
`deploy/` (Docker/Caddy/Litestream/VPS), `tools/` dan `config/` — script
root (`bun run dev`, `bun run build`, `bun run verify`) mendelegasikan ke
workspace yang tepat. Selengkapnya di
[docs/architecture.md](docs/architecture.md) dan ADR di
[docs/adr/](docs/adr/0001-stack-opsi-a.md).

## Jalur deploy

| Jalur                                                | Status                                                                                                                                       | Panduan                                                                                    |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Lokal dengan Bun                                     | ✅ Didukung                                                                                                                                  | Mulai cepat di atas, [deploy/README.md](deploy/README.md)                                  |
| Quickstart Docker (localhost)                        | ✅ Didukung untuk mencoba                                                                                                                    | Mulai cepat di atas, [deploy/README.md](deploy/README.md)                                  |
| Docker Compose di VPS sendiri (+ Caddy + Litestream) | ✅ Didukung, disarankan untuk produksi                                                                                                       | [deploy/README.md](deploy/README.md), [deploy/README.md](deploy/README.md#runbook-operasi) |
| Preview Cloudflare Tunnel                            | ✅ Hanya untuk preview                                                                                                                       | [docs/README.md](docs/README.md#preview-lewat-cloudflare-tunnel-ringkasan)                 |
| Hosting Cloudflare Workers / Vercel                  | 🗺️ Roadmap — build saat ini menargetkan Bun + SQLite, perlu port adapter/database dulu; profil portabelnya digambarkan di panduan deployment | [deploy/README.md](deploy/README.md), [Roadmap](#roadmap)                                  |

Semua konfigurasi ada di [deploy/README.md](deploy/README.md#konfigurasi-env).

## Aplikasi native (Tauri 2) — trial build

Satu shell native mencakup desktop dan mobile; isinya pemilih instance
tipis di sekeliling server self-hosted Anda, bukan salinan kedua aplikasi:

| Platform | Bundle                      | Status trial build                        |
| -------- | --------------------------- | ----------------------------------------- |
| Windows  | Installer NSIS, MSI         | Unsigned (SmartScreen memperingatkan)     |
| macOS    | `.app` universal, DMG       | Ad-hoc, belum dinotarisasi                |
| Linux    | AppImage, `.deb`, `.rpm`    | AppImage jalan di Arch/Debian/Ubuntu      |
| Android  | APK (debug + release), AAB  | APK debug bisa diinstal; release unsigned |
| iOS      | `.app` (simulator + device) | Simulator jalan; build device unsigned    |

Belum ada **unduhan resmi**. Bundle native hanya dibangun di workflow
manual _Trial Build (Tauri)_ (`.github/workflows/trial-build.yml`,
`workflow_dispatch` oleh pemilik), yang mengunggah artifact uji retensi
14 hari — tanpa tag, GitHub Release, atau publish apa pun. Release resmi
bertanda tangan hanya atas permintaan eksplisit pemilik. Sementara itu,
build sendiri:

```sh
bun install --frozen-lockfile
bun run native:dev     # jendela desktop pengembangan (butuh Rust stable)
bun run native:build   # bundle desktop sesuai OS Anda
```

Android butuh SDK/NDK + JDK 17, iOS butuh Xcode di macOS, Linux butuh
paket sistem WebKitGTK. Prasyarat lengkap per platform, perintah, secret
signing untuk release nanti, dan arti "unsigned" di tiap platform:
[apps/native/README.md](apps/native/README.md)
.

## Perintah sehari-hari

| Perintah                                                 | Fungsi                                                                                  |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `bun run verify`                                         | Semua gate: check:forbidden, Biome, svelte-check, test, dependency-cruiser, Knip, build |
| `bun run test`                                           | `bun test` — domain, importer, pairing/HMAC, auth undangan                              |
| `bun run server:add-account a@example.com b@example.com` | Tambah profil terpantau dari daftar email                                               |
| `bun run server:token-create alice@example.com`          | Buat token pairing (tampil sekali)                                                      |
| `bun run server:invite alice@example.com member`         | Buat tautan undangan 24 jam                                                             |
| `bun run server:sweep`                                   | Evaluasi alert + kirim outbox                                                           |
| `bun run server:preview-tunnel`                          | Preview satu perintah lewat Cloudflare Tunnel                                           |
| `bun run native:dev` / `bun run native:build`            | Shell native desktop (Tauri 2): pengembangan / bundle — apps/native/README.md           |
| `bun run native:android` / `bun run native:ios`          | Build native Android / iOS (SDK/NDK/JDK 17, resp. Xcode)                                |
| `bun run check:audit`                                    | `bun audit --audit-level=high`                                                          |

Daftar lengkap ada di [README.md](README.md#everyday-commands).

## Roadmap

- [ ] Antarmuka Bahasa Inggris (saat ini Bahasa Indonesia) dengan i18n.
- [ ] Jalur deploy Cloudflare dan Vercel kelas satu (port adapter +
      database hosted) di samping jalur Bun/Docker.
- [ ] Klien check-in referensi kecil agar tiap akun bisa melapor kuota
      dengan satu perintah.
- [ ] Kanal alert tambahan dan preferensi notifikasi per pengguna.
- [ ] Instance demo publik dengan data sintetis.
- [ ] Release native resmi bertanda tangan (Windows/macOS/Linux/Android/
      iOS) setelah pemilik menyetujui distribusi dan signing; sampai saat
      itu trial build hanya artifact manual.

## FAQ

**Apakah ini berafiliasi dengan Meta atau Muse?**
Tidak. Ini proyek open source komunitas yang independen. Lihat disclaimer
di bawah.

**Haruskah saya menyerahkan kata sandi atau cookie muse.ai?**
Tidak akan pernah. Itulah inti desain pairing: akun melapor dengan token
berscope sempit, bertanda tangan, dan bisa dicabut; dashboard hanya
menyimpan hash.

**Data kuota masuk dari mana?**
Dari check-in bertanda tangan (`POST /api/checkin`, lihat
[docs/README.md](docs/README.md#pairing-api--check-in-bertanda-tangan-ringkasan-kontrak)) atau importer bawaan untuk
format ekspor JSON proyek ini. Tidak ada scraping atau login ke muse.ai.

**Bisakah siapa pun mendaftar di instance saya?**
Tidak. Setelah admin pertama dibuat di `/setup`, pendaftaran invite-only:
tautan sekali pakai, 24 jam, terikat email, diterbitkan admin.

**Kenapa hanya Bun? Kenapa tanpa Node.js/npm?**
Satu alat untuk tiap pekerjaan membuat stack kecil, cepat, dan mudah
diaudit. Larangannya ditegakkan `bun run check:forbidden` dan CI; image produksi
berbasis `oven/bun`.

**Apa yang dibutuhkan untuk self-host?**
VPS kecil (1 vCPU / 2 GB RAM cukup), domain, dan opsional bucket S3/R2
untuk backup Litestream. Atau cukup Bun di komputer sendiri.

**Apakah data saya ter-backup?**
Bila profil Litestream diaktifkan, WAL SQLite tereplikasi kontinu ke
S3/R2 dengan retensi 30 hari, dan `deploy/restore-drill.sh` membuktikan
restore bekerja. Jalankan drill-nya sebulan sekali.

## Komunitas

- **Landing & dokumentasi:** <https://sandikodev.github.io/musang/>
  (diterbitkan dari branch `gh-pages`; `main` khusus source)
- **Discussions:** <https://github.com/sandikodev/musang/discussions> —
  tanya-jawab, ide, pamer karya, dan koordinasi komunitas
- **Wiki:** <https://github.com/sandikodev/musang/wiki> — panduan
  komunitas dan catatan bersama
- **Issues:** <https://github.com/sandikodev/musang/issues> — bug dan
  permintaan fitur yang konkret

## Kontribusi

Kontribusi diterima dengan senang hati — kode, dokumentasi, terjemahan,
dan klien check-in terutama. Baca [CONTRIBUTING.md](CONTRIBUTING.md) dan
[Code of Conduct](CODE_OF_CONDUCT.md). Isu keamanan lewat
[SECURITY.md](SECURITY.md), bukan issue publik.

<p align="center">
	<img src="packages/brand/assets/mascot.svg" alt="Musang, maskot musang penjaga malam" width="180">
</p>

> Aset brand (logo, maskot, banner, social preview, screenshot, demo GIF,
> favicon, ikon PWA) dibuat deterministik dari satu sumber vektor:
> jalankan `bun run brand:assets` (Python 3 + Pillow) setelah mengubah maskot.

## Disclaimer

Musang Online adalah proyek open source independen. Proyek ini **tidak
berafiliasi dengan, didukung oleh, atau disponsori oleh Meta** maupun tim
produk Muse. Nama “Muse” disebut hanya untuk menjelaskan akun apa yang
dibantu dipantau dashboard ini. Gunakan sesuai ketentuan layanan yang Anda
hubungkan, dan hanya untuk akun milik Anda atau yang Anda berwenang
memantaunya.

## Lisensi

[MIT](LICENSE) © 2026 sandikodev
