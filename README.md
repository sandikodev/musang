# Pantau Akun Muse

Dashboard mobile-first untuk memantau kuota dan saling pantau 24 akun Muse.
Stack bersih Opsi A: SvelteKit 3 + Svelte 5 (runes) + TypeScript strict, Bun
sebagai satu-satunya runtime/package manager/test runner, Biome satu-satunya
formatter/linter, Tailwind CSS v4, Valibot, Better Auth invite-only
(passkey + TOTP), Drizzle + `bun:sqlite` WAL, Docker + Caddy, Litestream.

Tidak ada Node.js/npm/yarn/pnpm/TSX/JSX/React/ESLint/Prettier di repo ini.
Penegaknya: `bun run larangan`, CI, dan image produksi berbasis `oven/bun`.

## Prasyarat

Hanya Bun 1.4.4 (lihat `mise.toml` / `packageManager` di package.json).

## Jalan lokal

```sh
bun install --frozen-lockfile
cp .env.example .env   # isi semua secret dengan nilai acak kuat
bun run db:migrate
bun run db:import-space <path>/ekspor-space-v1.json --dry-run
bun run db:import-space <path>/ekspor-space-v1.json
bun run --bun build
bun ./build            # http://127.0.0.1:3000
```

Pertama kali buka `/setup` untuk membuat admin pertama dengan `SETUP_TOKEN`.
Setelah itu registrasi publik tertutup: pengguna baru hanya lewat undangan.

## Fase 4: admin, keamanan, push

- `/admin` (hanya role admin, ditegakkan di server): tambah akun cukup tempel
  daftar email, undangan sekali pakai 24 jam (tautan tampil sekali, bisa
  dicabut), token pairing per profil (secret tampil sekali, cabut/rotasi),
  akses per profil, audit log, status kanal/outbox/backup.
- `/keamanan`: daftarkan/hapus passkey, aktifkan TOTP (QR + secret + backup
  code tampil sekali, verifikasi sebelum aktif, matikan dengan kata sandi),
  dan aktifkan notifikasi push per perangkat. Login passkey tersedia di
  `/login`.
- Web Push: buat kunci dengan `bun run vapid:buat`, isi `VAPID_*` di `.env`.
  Alert kuota kritis masuk outbox per penerima/subscription lalu dikirim
  sweep dengan retry backoff; subscription mati (404/410) dibersihkan.
  Telegram dan email webhook adalah kanal fallback opsional lewat env.
- Ikon PWA PNG dibuat ulang dengan `bun run ikon:buat`.

Untuk pengembangan: `bun run dev`.

## Preview lewat Cloudflare Tunnel

Satu perintah untuk mencoba dari perangkat lain sebelum ada VPS:

```sh
bun run preview:tunnel
```

Memakai `.env.preview` + `data/preview.db` terpisah, membuka Quick Tunnel
Cloudflare, dan mencetak URL preview. Panduan lengkap, tunnel bernama
dengan domain sendiri, dan troubleshooting ada di
`docs/preview-cloudflare-tunnel.md`.

## Perintah sehari-hari

| Perintah                                  | Fungsi                                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| `bun run verify`                          | Semua gate: larangan, Biome, svelte-check, test, dependency-cruiser, Knip, build |
| `bun run test`                            | `bun test` (domain, importer, pairing/HMAC, auth invite)                         |
| `bun run format`                          | Biome check + tulis                                                              |
| `bun run akun:tambah a@x.id b@y.id`       | Tambah akun cukup dengan daftar email                                            |
| `bun run token:buat email@x.id`           | Buat token pairing check-in (tampil sekali)                                      |
| `bun run token:cabut email@x.id`          | Cabut semua token pairing profil                                                 |
| `bun run undangan:buat email@x.id member` | Buat tautan undangan 24 jam                                                      |
| `bun run alert:sweep`                     | Evaluasi alert + kirim outbox push/telegram/email (sidecar compose)              |
| `bun run vapid:buat`                      | Buat pasangan kunci VAPID untuk Web Push                                         |
| `bun run secret:buat`                     | Buat/tambal `.env` produksi tanpa mencetak secret                                |
| `bun run db:cek <file.db>`                | Verifikasi integritas + hitung profil file database                              |
| `bun run db:snapshot <sumber> <tujuan>`   | Snapshot konsisten SQLite (VACUUM INTO)                                          |
| `bun run ikon:buat`                       | Buat ulang ikon PWA PNG 192/512/maskable                                         |
| `bun run preview:tunnel`                  | Preview satu perintah lewat Cloudflare Tunnel (database preview terpisah)        |
| `bun run audit`                           | `bun audit --audit-level=high`                                                   |

## Check-in akun

Tiap profil punya token pairing sendiri, scope hanya `checkin:write`.
Kirim `POST /api/checkin` dengan header `Authorization: Bearer pk_<id>_<secret>`,
`x-timestamp` (epoch ms), `x-nonce`, `idempotency-key`, dan `x-signature`
= HMAC-SHA256(secret, `timestamp.nonce.idempotencyKey.body`).
Body JSON versi 1: `{ "version": 1, "usedPercent": 42, "resetAt": "…", "status": "siap" }`.
Password/cookie muse.ai tidak pernah diterima atau disimpan.

## Struktur

```
src/routes/            tipis: load/action/endpoint memanggil application
src/lib/domain/        murni: aturan kuota, alert, pairing HMAC
src/lib/server/        auth, db, env, application (use-case), skema Drizzle
src/lib/ui/            komponen presentasional
src/service-worker/    cache shell/aset saja, bukan data privat
scripts/               migrasi, impor, tambah akun, token, undangan, sweep
deploy/                bootstrap VPS, deploy/rollback, secret, restore drill
drizzle/               migrasi SQL ter-commit (ditulis manual, direview)
docs/adr/              keputusan arsitektur
```

## Deploy ke VPS (siap, belum dijalankan)

Semua artefak deployment sudah disiapkan dan image pihak ketiga dipin
tag + digest: Bun 1.4.4-slim, Caddy 2.11.9-alpine, Litestream 0.5.21.
Panduan lengkap untuk non-DevOps ada di `docs/deploy-vps.md`; ringkasnya:

```sh
sh deploy/bootstrap-vps.sh        # sekali, sebagai root di VPS baru
sh deploy/buat-secret.sh --domain pantau.contoh.id --email admin@contoh.id
sh deploy/deploy.sh --ekspor ekspor-space-v1.json
sh deploy/restore-drill.sh        # setelah backup Litestream aktif
```

Yang masih dibutuhkan dari pemilik: VPS (akses SSH), domain/subdomain,
bucket object storage untuk backup, dan keputusan kanal alert. Secret dan
kredensial dimasukkan langsung di server, tidak lewat chat.
