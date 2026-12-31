# Dokumentasi Musang Online

`docs/` sengaja ramping: hanya arsitektur kanonik + ADR. Panduan
operasional tinggal di samping kodenya supaya tidak basi; panduan pengguna
yang panjang hidup di situs dan Wiki.

| Topik                                | Di mana                                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Arsitektur (kanonik, Inggris)        | [`architecture.md`](architecture.md)                                                                                              |
| Hutang arsitektur + status           | [`hutang-arsitektur.md`](hutang-arsitektur.md) — gap ADR 0008/0009, yang selesai, dan sisa jujurnya                               |
| Keputusan arsitektur                 | [`adr/`](adr/0001-stack-opsi-a.md) — mulai dari 0001, terbaru 0009 (kamar akun terisolasi di perangkat + login pemilik sederhana) |
| Deploy, konfigurasi, backup, runbook | [`../deploy/README.md`](../deploy/README.md)                                                                                      |
| Build native (Tauri) + trial build   | [`../apps/native/README.md`](../apps/native/README.md)                                                                            |
| Aset & token brand                   | [`../packages/brand/README.md`](../packages/brand/README.md)                                                                      |
| Situs publik                         | <https://sandikodev.github.io/musang/>                                                                                            |
| Wiki komunitas                       | <https://github.com/sandikodev/musang/wiki>                                                                                       |
| Diskusi                              | <https://github.com/sandikodev/musang/discussions>                                                                                |

## Pairing API — check-in bertanda tangan (ringkasan kontrak)

Setiap profil yang dipantau melaporkan kuota/status lewat check-in dengan
token pairing-nya sendiri. Invariant-nya: **kata sandi atau cookie sesi
muse.ai tidak pernah diterima, disimpan, atau dikirim.** Token hanya bisa
melaporkan kuota/status satu profil dan bisa dicabut kapan pun. Rasional:
[ADR 0002](adr/0002-pairing-tanpa-kredensial.md).

Token diterbitkan admin di `/admin` atau CLI
(`bun run server:token-create alice@example.com`), ditampilkan **sekali**,
berbentuk `pk_<token-id>_<secret>` (secret = 64 hex kecil). Server hanya
menyimpan hash SHA-256 secret; secret diturunkan dari
`PAIRING_MASTER_SECRET`, jadi database bocor saja tidak bisa memalsukan
check-in. Rotasi master secret membatalkan semua token. Cabut:
`bun run server:token-revoke alice@example.com` atau di `/admin`.

### Endpoint

```http
POST /api/checkin
Authorization: Bearer <redacted><token-id>_<secret>
x-timestamp: <epoch milidetik, selisih maks ±5 menit dari server>
x-nonce: <unik per request per token; reuse = replay, ditolak>
idempotency-key: <unik per check-in logis per profil>
x-signature: <hex kecil HMAC-SHA256>
Content-Type: application/json
```

Tanda tangan: HMAC-SHA256 atas string kanonik
`<timestamp>.<nonce>.<idempotency-key>.<raw-body>`, dikunci secret token
(bagian hex setelah `_` terakhir). Tandatangani **byte body persis** yang
dikirim; serialisasi ulang JSON akan merusak tanda tangan. Perbandingan di
server timing-safe.

Body skema versi 1 (divalidasi Valibot; di luar skema → `422`, tidak ada
yang dicatat):

```json
{
	"version": 1,
	"usedPercent": 42,
	"additionalUsedPercent": 10,
	"resetAt": "2027-01-01T00:00:00.000Z",
	"status": "siap",
	"currentTask": "Reviewing the release notes",
	"recordedAt": "2026-12-31T02:54:14.000Z"
}
```

`version` wajib `1`; `usedPercent` wajib 0–100; `additionalUsedPercent`
opsional 0–100 atau `null` (meter additional tokens terpisah dari kuota
mingguan; payload lama tanpa field ini tetap sah); `resetAt` ISO 8601 atau
`null`; `status` salah satu `siap`/`sibuk`/`istirahat`/`bermasalah`
(default `siap`); `currentTask` ≤ 200 karakter atau `null`; `recordedAt`
ISO 8601 (default waktu terima server).

Respons sukses: `200 { "ok": true, "duplicate": false, "profile": "…" }`;
retry idempoten (idempotency-key sama) mengembalikan `duplicate: true`
tanpa mencatat dua kali. Error `{ "error": "…" }` dengan status: `400`
header tanda tangan hilang, `401` token tidak dikenal/dicabut/kedaluwarsa,
timestamp di luar jendela, atau tanda tangan salah, `404` profil sudah
tidak ada, `409` nonce dipakai ulang, `422` body tidak valid.

Pedoman klien: jam harus sinkron (NTP, < 5 menit); retry aman memakai
idempotency-key yang sama dengan nonce/timestamp/tanda tangan baru; jangan
pernah mencatat token di log; check-in tiap beberapa menit atau saat
berubah sudah cukup (profil ditandai basi setelah 24 jam tanpa check-in).
Contoh klien Bun tanpa dependensi (WebCrypto) ada di Wiki.

## Konfigurasi (ringkasan)

Semua konfigurasi adalah environment variable, divalidasi saat startup
dengan Valibot (`apps/server/src/lib/server/env.ts`) — aplikasi gagal cepat
dengan pesan jelas daripada jalan setengah terkonfigurasi. Template
kanonik: [`../apps/server/.env.example`](../apps/server/.env.example);
`.env` asli tinggal di **root repo**, tidak pernah ter-commit, dibuat di
tempat (`bun run server:secret` atau `sh deploy/buat-secret.sh`, izin 600,
secret tidak dicetak). Tabel lengkap tiap variabel ada di
[`../deploy/README.md`](../deploy/README.md#konfigurasi-env).

Yang wajib di produksi: `DOMAIN` (tanpa `https://`), `BETTER_AUTH_URL`
(URL publik persis; passkey terikat domain ini), `BETTER_AUTH_SECRET`,
`SETUP_TOKEN`, `PAIRING_MASTER_SECRET`. Mengganti `BETTER_AUTH_SECRET`
membatalkan sesi; mengganti `PAIRING_MASTER_SECRET` membatalkan semua
token pairing; mengganti pasangan kunci VAPID membatalkan subscription
push. Jangan rotasi sembarangan.

## Preview lewat Cloudflare Tunnel (ringkasan)

Cara tercepat mencoba dari HP sebelum ada VPS: aplikasi jalan lokal,
Cloudflare Tunnel memberi URL HTTPS publik sementara. Prasyarat: Bun 1.4.4
dan `cloudflared` terpasang, lalu dari root repo:

```sh
bun run server:preview-tunnel                                   # Quick Tunnel
bun run server:preview-tunnel -- --ekspor <path>/ekspor.json    # + impor akun
bun run server:preview-tunnel -- --tanpa-tunnel                 # lokal saja, 127.0.0.1:4173
bun run server:preview-tunnel -- --hostname musang.contoh.id    # tunnel bernama (token via env)
```

Script membuat `.env.preview` (izin 600) + `data/preview.db` terpisah dari
dev/produksi, migrasi + impor idempoten, build, jalan di `127.0.0.1:4173`
(`--port` untuk mengganti), lalu menyamakan `BETTER_AUTH_URL` dengan URL
tunnel dan me-restart aplikasi agar cookie/passkey benar. Token setup ada
di `.env.preview` baris `SETUP_TOKEN` (atau `--tampilkan-token-setup` di
terminal sendiri); jangan dibagikan. URL Quick Tunnel berubah tiap restart
sehingga passkey tidak awet — untuk passkey tetap pakai tunnel bernama
dengan domain sendiri (`CLOUDFLARED_TUNNEL_TOKEN` lewat env, tidak disimpan
ke repo) atau deployment VPS. Preview bukan produksi: tidak ada backup,
siapa pun yang punya URL bisa membuka halaman login. Mulai dari nol: hapus
`data/preview.db*` dan `.env.preview`, jalankan lagi.

## Checklist pengaturan GitHub (maintainer)

Materi siap salin untuk panel About `sandikodev/musang`:

- **Description:** "Musang Online — self-hosted, mobile-first quota watch
  for multiple Meta Muse (muse.ai) accounts — weekly usage %,
  additional tokens, reset countdowns & mutual alerts. Invite-only
  passkey/TOTP; no Muse passwords or cookies stored. Unofficial."
- **Website:** <https://sandikodev.github.io/musang/> (branch orphan
  `gh-pages`; `main` tetap source-only). Jangan arahkan ke instance
  produksi privat.
- **Social preview:** unggah `packages/brand/assets/social-preview.png`
  (Settings → General → Social preview).
- **Topics:** `muse-ai`, `meta-muse`, `muse`, `quota`, `quota-tracker`,
  `usage-tracker`, `ai-usage`, `token-usage`, `multi-account`,
  `self-hosted`, `dashboard`, `pwa`, `sveltekit`, `bun`, `sqlite`,
  `passkey`, `totp`, `alerts`.
- **Features:** Issues, Discussions, Wiki aktif; Projects nonaktif kecuali
  ada pemakaian nyata.
- **Pull requests:** squash merge saja, sarankan update branch, hapus
  branch otomatis setelah merge.
- **Branch protection `main`:** wajib lulus CI `verify`, branch harus
  up-to-date.
- **Security:** private vulnerability reporting, Dependabot alerts, secret
  scanning + push protection.
- **Releases:** hanya atas permintaan eksplisit pemilik; trial build native
  tidak pernah membuat tag/release (lihat `apps/native/README.md`).
