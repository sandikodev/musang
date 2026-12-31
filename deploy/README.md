# Deployment & operasi Musang Online

Musang Online adalah satu proses Bun dengan file SQLite (`bun:sqlite` +
Drizzle, SvelteKit `adapter-bun`), sweep alert tiap menit, dan backup
Litestream opsional. Bentuk itu menentukan di mana ia bisa jalan apa adanya:

| Jalur                                  | Status                                                               | Biaya perkiraan                                          |
| -------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------- |
| Lokal dengan Bun                       | **Teruji** (migrasi + start, `/healthz`, tes alur auth)              | $0                                                       |
| Docker quickstart (localhost)          | Sintaks compose tervalidasi CI; image dibangun CI                    | $0                                                       |
| Docker self-hosted / VPS (Caddy HTTPS) | Terkirim (`deploy/compose.yaml` + script di folder ini)              | VPS kecil ±$4–6/bln                                      |
| Cloudflare Workers + D1                | **Belum diimplementasikan, belum teruji** — profil portabel di bawah | Free tier di atas kertas; anggarkan $5/bln (catatan CPU) |
| Vercel + Neon Postgres                 | **Belum diimplementasikan, belum teruji** — profil portabel di bawah | $0 Hobby + Neon free (non-komersial); Pro $20/seat/bln   |

Kendala jujur: `bun:sqlite` dan `adapter-bun` tidak jalan di Cloudflare
Workers atau Vercel Functions. Dua jalur itu profil migrasi terpisah,
digambarkan konkret di bawah dengan template konfigurasi, sengaja tidak
digabung ke stack utama. Tidak ada yang dikompromikan di stack utama demi
keduanya.

Semua perintah compose dijalankan dari **root repo** dengan bentuk:

```sh
docker compose --env-file .env -f deploy/compose.yaml <perintah>
```

`--env-file .env` wajib: `.env` tinggal di root, sedangkan folder proyek
compose adalah `deploy/`; tanpa flag itu interpolasi `${DOMAIN}` tidak
terbaca. Script `deploy/*.sh` sudah memakai bentuk ini. Build context
adalah root repo dengan `dockerfile: deploy/Dockerfile`.

Pertama jalan di jalur mana pun: buka `/setup`, buat admin pertama dengan
`SETUP_TOKEN`, lalu undang semua orang dari `/admin`. Registrasi hanya
lewat undangan; tidak ada sign-up publik.

## 1. Lokal dengan Bun (teruji)

Butuh Bun ≥ 1.4. Tidak ada runtime lain yang dipakai atau dibutuhkan.

```sh
bun install --frozen-lockfile
bun run server:secret             # membuat .env (izin 600) dengan secret acak
# Edit .env: BETTER_AUTH_URL=http://localhost:3000 untuk pemakaian lokal.
bun run db:migrate                # membuat ./data/app.db
bun run build
bun run start                     # http://localhost:3000
```

Lalu buka `http://localhost:3000/setup` dan tempel `SETUP_TOKEN` dari
`.env` sendiri. Untuk pengembangan: `bun run dev`. Sweep alert adalah job
sekali jalan terpisah; jalankan `bun run server:sweep` dengan timer semenit
bila ingin alert lokal (produksi melakukannya untukmu).

Path database relatif dijangkar ke root repo, jadi `./data/app.db` selalu
berarti `<root>/data/app.db` dari folder mana pun server dijalankan.

## 2. Docker

### Quickstart, satu perintah (localhost saja)

Hanya Docker yang dibutuhkan di host — secret dibuat di dalam container Bun
sekali pakai:

```sh
sh deploy/buat-secret.sh && docker compose --env-file .env -f deploy/compose.quickstart.yaml up --build
```

Buka `http://localhost:3000/setup`; token setup adalah `SETUP_TOKEN` di
`.env`. Aplikasi terikat `127.0.0.1` saja, migrasi jalan otomatis saat
start, data di volume `quickstart-data`. Pakai
`QUICKSTART_PORT=8080 docker compose --env-file .env -f deploy/compose.quickstart.yaml up`
bila port 3000 terpakai. Ini untuk mencoba, bukan produksi: tanpa HTTPS,
tanpa sweep, tanpa backup.

### Produksi self-hosted (VPS)

`deploy/compose.yaml` adalah bentuk produksi: Caddy (HTTPS otomatis) di
depan aplikasi, sidecar sweep tiap menit, backup Litestream opsional ke
S3/R2 (profil `backup`). Port aplikasi tidak pernah dipublikasikan; hanya
80/443 Caddy. Host mana pun yang menjalankan Docker Compose — VPS, home
server, NAS — bisa menjalankan file yang sama; arahkan `DOMAIN` di `.env`
ke hostname yang resolve ke host itu.

#### Yang disiapkan pemilik

Secret dan kredensial **dimasukkan langsung di server**, tidak pernah lewat
chat: (1) VPS dengan akses SSH, (2) domain/subdomain yang DNS-nya bisa
diarahkan ke VPS (passkey terikat domain ini — pilih yang tetap),
(3) bucket object storage untuk backup (boleh menyusul, sangat disarankan
sebelum cutover), (4) keputusan kanal alert (Web Push saja cukup untuk
mulai).

Spesifikasi minimum: 1 vCPU (nyaman 2), RAM 2 GB (nyaman 4 GB), disk
20 GB SSD (nyaman 40 GB), Debian 12+ atau Ubuntu 24.04 LTS 64-bit, IPv4
publik dengan port 22/80/443 bisa dibuka. RAM 2 GB cukup karena batas
container total di bawah 1,2 GB.

#### Langkah demi langkah

1. **DNS** — record `A` subdomain → IPv4 VPS; `AAAA` hanya bila IPv6
   yakin. Sertifikat HTTPS tidak terbit sebelum DNS benar.
2. **Bootstrap** — unggah repo ke VPS, lalu `sh deploy/bootstrap-vps.sh`
   (idempoten, tidak menghapus data: Docker + Compose resmi, user
   `deploy`, firewall hanya SSH/80/443, fail2ban, zona waktu
   Asia/Jakarta, direktori `/opt/musang`). Keluar, masuk lagi sebagai
   `ssh deploy@<ip-vps>`.
3. **Kode** — `git clone <url-repo> /opt/musang` atau unzip arsip ke sana.
4. **Secret** — `sh deploy/buat-secret.sh --domain musang.contoh.id --email admin@contoh.id`
   membuat `.env` izin 600 berisi secret acak + kunci Web Push, tanpa
   menampilkan secret. Aman diulang: nilai lama dipertahankan. Isi
   `TELEGRAM_*`/`EMAIL_*` di `.env` bila kanal itu diinginkan.
5. **Deploy pertama** — unggah ekspor akun bila ada, lalu
   `sh deploy/deploy.sh --ekspor ekspor-space-v1.json`. Script memeriksa
   prasyarat, build image bertag git SHA, snapshot DB lama (bila ada),
   migrasi, impor akun (sekali; ulang tidak menggandakan), start
   app+sweep+Caddy, healthcheck; bila gagal dan ada versi sebelumnya,
   rollback otomatis. Setelahnya hapus file ekspor dari server atau simpan
   di luar direktori aplikasi.
6. **Admin pertama** — buka `https://<domain>/setup`, isi nama/email/kata
   sandi kuat (≥ 12 karakter) + `SETUP_TOKEN` dari `.env` server. Setelah
   admin terbuat registrasi publik tertutup. Di `/keamanan`: daftarkan
   passkey dan aktifkan TOTP; simpan backup code di tempat aman.
7. **Backup Litestream** — buat bucket khusus + kredensial least-privilege,
   lalu di server:

   ```sh
   cp deploy/litestream.yml.example deploy/litestream.yml
   nano .env   # isi LITESTREAM_BUCKET, REGION, ENDPOINT, ACCESS_KEY_ID, SECRET_ACCESS_KEY
   docker compose --env-file .env -f deploy/compose.yaml --profile backup up -d
   sh deploy/restore-drill.sh
   ```

   R2: `LITESTREAM_REGION=auto`, endpoint
   `https://<account-id>.r2.cloudflarestorage.com`. AWS S3: region bucket,
   endpoint dikosongkan. Restore drill mengembalikan backup ke file
   sementara, memeriksa integritas + hitung profil, lalu menghapus file
   uji. Ulangi sebulan sekali — backup yang belum pernah di-restore
   dianggap tidak ada.
8. **Uji perangkat nyata** — HTTPS valid + login admin; dashboard
   menampilkan semua akun; saringan bekerja; passkey login di HP; TOTP
   bisa; push aktif di `/keamanan` dan alert uji terkirim; token pairing
   dari `/admin` dan check-in pertama tampil; restore drill lulus;
   `docker compose --env-file .env -f deploy/compose.yaml ps` semua sehat.

#### Update & rollback

```sh
cd /opt/musang
sh deploy/deploy.sh            # atau --arsip <file.zip>; --backup untuk Litestream
```

Snapshot pra-deploy di `backups/`, riwayat di `backups/riwayat-deploy.txt`.
Rollback manual:

```sh
docker images musang
cat backups/riwayat-deploy.txt
sh deploy/rollback.sh <tag-lama> backups/pra-deploy-<stamp>.db
```

Tanpa argumen snapshot hanya image yang dikembalikan. Migrasi dibuat
backward-compatible satu langkah, jadi rollback image saja biasanya cukup.

Validasi sekali di VPS:

```sh
docker compose --env-file .env -f deploy/compose.yaml config -q && echo "compose valid"
docker compose --env-file .env -f deploy/compose.yaml run --rm caddy caddy validate --config /etc/caddy/Caddyfile
docker compose --env-file .env -f deploy/compose.yaml --profile backup run --rm litestream doctor -config /etc/litestream.yml
curl -fsS https://<domain>/healthz
```

## Konfigurasi (.env)

Semua konfigurasi environment variable, divalidasi startup dengan Valibot
(`apps/server/src/lib/server/env.ts`). Template kanonik
[`../apps/server/.env.example`](../apps/server/.env.example) — salin ke
`.env` di root repo dan isi. Jangan pernah commit `.env` asli atau
mengirim isinya lewat chat; di server buat di tempat
(`bun run server:secret` / `sh deploy/buat-secret.sh`, izin 600).

Wajib di produksi:

| Variabel                | Contoh                     | Catatan                                                                                                             |
| ----------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `DOMAIN`                | `musang.contoh.id`         | Tanpa `https://`. Dipakai Caddy (HTTPS otomatis) + compose. DNS harus mengarah ke server sebelum sertifikat terbit. |
| `BETTER_AUTH_URL`       | `https://musang.contoh.id` | URL publik persis, cocok dengan `DOMAIN`. Passkey terikat domain ini. Lokal: `http://localhost:3000`.               |
| `BETTER_AUTH_SECRET`    | acak ≥ 32 karakter         | Mengganti membatalkan sesi.                                                                                         |
| `SETUP_TOKEN`           | acak ≥ 16 karakter         | Gerbang sekali pakai admin pertama di `/setup`; tetap rahasiakan setelah setup.                                     |
| `PAIRING_MASTER_SECRET` | acak ≥ 32 karakter         | Mengganti membatalkan **semua** token pairing.                                                                      |

Runtime (biasanya diatur compose): `DATABASE_PATH` (`/data/app.db` di
Docker, `./data/app.db` lokal — relatif dijangkar ke root repo), `HOST`,
`PORT`, `APP_IMAGE_TAG`, `APP_VERSION`, `GIT_SHA`.

Web Push (opsional, disarankan; dibuat `bun run server:vapid` atau script
secret): `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` wajib berpasangan
(startup gagal bila satu saja), `VAPID_SUBJECT` berupa `mailto:` atau URL
`https://`. Mengganti pasangan membatalkan subscription lama.

Litestream (opsional, sangat disarankan): `LITESTREAM_BUCKET`,
`LITESTREAM_REGION` (`auto` untuk R2), `LITESTREAM_ENDPOINT`,
`LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`,
`LITESTREAM_REPLICA_URL` (penanda opsional untuk halaman admin; URL tidak
diekspos UI). Konfigurasi pasangannya `deploy/litestream.yml` dibuat dari
`deploy/litestream.yml.example` di server (tidak ter-commit).

Kanal alert fallback (opsional): Telegram `TELEGRAM_BOT_TOKEN` +
`TELEGRAM_CHAT_ID` berpasangan; email webhook `EMAIL_WEBHOOK_URL` +
`EMAIL_ALERT_TO` (wajib bila URL diisi) + `EMAIL_WEBHOOK_TOKEN` opsional —
aplikasi POST JSON `{to, subject, text}` ke webhook.

Preview memakai `.env.preview` + `data/preview.db` terpisah yang dibuat
otomatis; jangan pakai konfigurasi preview untuk produksi (lihat
[`../docs/README.md`](../docs/README.md#preview-lewat-cloudflare-tunnel-ringkasan)).

`.env` lokal minimal untuk mencoba (isi tiga secret dengan nilai acak):

```dotenv
DOMAIN=localhost
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=<acak-panjang>
SETUP_TOKEN=<acak-panjang>
PAIRING_MASTER_SECRET=<acak-panjang>
DATABASE_PATH=./data/app.db
HOST=127.0.0.1
PORT=3000
```

## Runbook operasi

```sh
cd /opt/musang
docker compose --env-file .env -f deploy/compose.yaml ps
docker compose --env-file .env -f deploy/compose.yaml logs -f app
docker compose --env-file .env -f deploy/compose.yaml logs -f sweep
sh deploy/deploy.sh               # update (snapshot + migrasi + healthcheck)
sh deploy/restore-drill.sh        # uji restore (sebulan sekali)
```

Sweep berjalan sebagai sidecar compose tiap menit: evaluasi alert lalu
kirim outbox (push/telegram/email) dengan retry backoff. Contoh systemd
timer di `deploy/systemd/` adalah alternatif — jangan jalankan keduanya.

Backup: Litestream 0.5.21 mereplikasi WAL kontinu ke S3/R2, snapshot
harian, retensi 30 hari (`snapshot.retention: 720h` di
`deploy/litestream.yml`). Snapshot pra-deploy di `backups/`; hapus yang
lama berkala.

Insiden umum:

- `/readyz` 503: cek volume `app-data`, izin file DB, log app.
- Halaman "Sedang pemeliharaan": app down, Caddy sehat; cek `ps` + log app.
- Sertifikat tidak terbit: DNS/port 80/443; cek log caddy.
- Login/passkey gagal: `BETTER_AUTH_URL` harus persis `https://<domain>`;
  mengganti domain membatalkan passkey lama.
- Check-in 401: token dicabut/kedaluwarsa, jam pengirim melenceng > 5
  menit, atau tanda tangan salah; rotasi token dari `/admin`.
- Alert dobel: periksa index `alerts_active_dedupe`, dedupe-key outbox,
  log sweep.
- Push tidak sampai: perangkat subscribe di `/keamanan`, `VAPID_*`
  berpasangan; subscription 404/410 dibersihkan sweep otomatis.
- Backup berhenti: log litestream, kredensial bucket,
  `litestream doctor -config /etc/litestream.yml`.
- Disk penuh: log container sudah dirotasi; periksa `backups/`.

Cutover dari sistem lama: umumkan freeze (sistem lama read-only), ekspor
final lalu `sh deploy/deploy.sh --ekspor <ekspor-final.json> --impor-ulang`
(impor idempoten), rotasi semua token pairing dari `/admin`, pastikan
backup + restore drill lulus, pantau 24–72 jam, sistem lama tetap fallback
read-only selama masa pantau. Kriteria rollback cutover (putuskan sebelum
mulai): healthcheck publik gagal > 15 menit, check-in gagal berulang,
alert dobel, atau data profil tidak lengkap. Rollback: kembali ke sistem
lama sebagai sumber kebenaran dan perbaiki di staging — jangan utak-atik
produksi sambil panik.

## 3. Cloudflare Workers + D1 (profil portabel, belum diimplementasikan)

D1 adalah SQLite terhosting, jadi ini port terdekat: skema Drizzle
(`drizzle-orm/sqlite-core`) dan SQL di `apps/server/drizzle/*.sql` terbawa.
Template: [`cloudflare/wrangler.toml.example`](cloudflare/wrangler.toml.example).

Perubahan kode yang dibutuhkan, sebagai satu migrasi terpisah:

1. Ganti `@sveltejs/adapter-bun` dengan `@sveltejs/adapter-cloudflare` di
   `apps/server/vite.config.ts` (jaga bisa diganti env var agar build Bun
   tetap default).
2. Ganti singleton `bun:sqlite` di `apps/server/src/lib/server/db.ts`
   dengan `drizzle-orm/d1` atas binding `DB` dari `event.platform.env`;
   handle DB jadi per-request, jadi pemanggil `auth()`/`getDb()` harus
   menerimanya eksplisit.
3. `env.ts` membaca `process.env`; di Workers secret/var datang lewat
   platform env (`wrangler secret put …`), jadi parsing env harus menerima
   record injeksi.
4. `migrate.ts` membaca SQL dari disk; pakai
   `wrangler d1 migrations apply` dan buang migrator runtime.
5. Sweep menjadi handler `scheduled` di belakang Cron Trigger template;
   script CLI tetap alat lokal Bun terhadap DB hasil ekspor.
6. Litestream hilang; andalkan D1 Time Travel (7 hari di free) + ekspor
   berkala `wrangler d1 export`.

Estimasi free tier (batas vendor dicek 31 Desember 2026): Workers Free
100k request/hari; D1 free 5M baris baca + 100k baris tulis/hari, 5 GB —
jauh di atas trafik aplikasi ini. Jebakannya CPU: Workers Free 10 ms CPU
per request, dan hashing kata sandi Better Auth saja kemungkinan
melebihinya, jadi login bisa gagal di free plan. Anggarkan Workers Paid
$5/bln. **Belum teruji:** tidak ada bagian profil ini yang pernah dibangun
atau dijalankan.

## 4. Vercel + Neon Postgres (profil portabel, belum diimplementasikan)

Vercel Functions tidak punya disk persisten dan tidak punya runtime Bun,
jadi ini port yang lebih besar: database harus pindah ke Postgres.
Template: [`vercel/vercel.json.example`](vercel/vercel.json.example).

Perubahan kode yang dibutuhkan, sebagai satu migrasi terpisah:

1. Ganti `adapter-bun` dengan `@sveltejs/adapter-vercel`. Function-nya
   jalan di runtime Node Vercel, yang melanggar konvensi Bun-only repo ini
   — alasan utama profil ini tidak di stack utama. Menerimanya keputusan
   terpisah yang disengaja.
2. Tulis ulang `apps/server/src/lib/server/schema.ts` dari
   `drizzle-orm/sqlite-core` ke `drizzle-orm/pg-core` dan buat ulang
   migrasi Postgres; SQL SQLite tidak terbawa. Arahkan Drizzle ke Neon
   dengan secret `DATABASE_URL`, per-request seperti profil Cloudflare.
   Provider adapter Drizzle Better Auth menjadi `pg`.
3. Perubahan injeksi env yang sama; tanpa migrator runtime — jalankan
   migrasi dari CI/lokal terhadap Neon sebelum deploy.
4. Sweep semenit tidak muat di cron Vercel Hobby (harian saja). Opsi:
   route `/api/cron/sweep` terlindungi yang dipukul scheduler eksternal
   tiap menit, atau Vercel Pro cron. Cron harian template hanya
   placeholder, bukan perilaku setara.
5. Tanpa Litestream dan file lokal: backup adalah point-in-time restore
   Neon; yang berbasis file pindah ke object storage.

Estimasi free tier (dicek 31 Desember 2026): Vercel Hobby $0 dengan 1M
invokasi function + 100 GB transfer/bln, hanya untuk personal
non-komersial; Neon free 1 GB + 100 compute-hour/bln. Deployment komersial
berarti Vercel Pro ($20/seat/bln) + pemakaian Neon. **Belum teruji.**
