# Deploy ke VPS — langkah demi langkah

Panduan ini untuk memasang Pantau Akun Muse di satu VPS kecil. Semua
perintah dijalankan di VPS lewat SSH. Tidak ada yang perlu dipasang manual
selain yang dilakukan script bootstrap.

## Yang dibutuhkan dari pemilik

Siapkan empat hal ini. Secret dan kredensial **dimasukkan langsung di
server**, tidak pernah dikirim lewat chat.

1. **VPS** — akses SSH (alamat IP/host, user awal biasanya `root`, dan kunci
   SSH). Spesifikasi minimum di bawah.
2. **Domain/subdomain** — mis. `pantau.contoh.id`, yang DNS-nya bisa Anda
   arahkan ke VPS. Passkey terikat ke domain ini, jadi pilih yang tetap.
3. **Bucket object storage** untuk backup (S3 atau Cloudflare R2) —
   nama bucket, region/endpoint, access key, dan secret key khusus bucket
   itu. Boleh menyusul setelah aplikasi jalan, tapi sangat disarankan
   sebelum cutover.
4. **Keputusan kanal alert** — cukup Web Push di perangkat, atau ditambah
   Telegram dan/atau email. Push saja sudah cukup untuk mulai.

## Spesifikasi VPS minimum

| Hal      | Minimum                                                | Nyaman    |
| -------- | ------------------------------------------------------ | --------- |
| CPU      | 1 vCPU                                                 | 2 vCPU    |
| RAM      | 2 GB                                                   | 4 GB      |
| Disk     | 20 GB SSD                                              | 40 GB SSD |
| OS       | Debian 12+ atau Ubuntu 24.04 LTS, 64-bit (amd64/arm64) | sama      |
| Jaringan | IPv4 publik, port 22/80/443 bisa dibuka                | sama      |

RAM 2 GB cukup karena batas container total di bawah 1,2 GB; sisanya untuk
build image dan sistem operasi.

## Langkah 1 — DNS

Di pengelola domain, buat record:

- `A` — nama subdomain (mis. `pantau`) → IPv4 VPS.
- `AAAA` — hanya bila VPS punya IPv6 dan Anda yakin; bila ragu, lewati.

Tunggu sampai `ping pantau.contoh.id` menunjukkan IP VPS. Sertifikat HTTPS
tidak bisa terbit sebelum DNS benar.

## Langkah 2 — Bootstrap VPS

Masuk SSH sebagai root, unggah repo ini ke VPS (git clone atau salin
arsip zip), lalu:

```sh
cd pantau-akun-muse-app
sh deploy/bootstrap-vps.sh
```

Script ini idempoten (aman diulang) dan tidak menghapus data. Ia memasang
Docker + Compose dari repo resmi Docker, membuat user `deploy`, menyalakan
firewall (hanya SSH, 80, 443), fail2ban, zona waktu Asia/Jakarta, dan
direktori `/opt/pantau-akun-muse`.

Setelah itu keluar dan masuk lagi sebagai user deploy:

```sh
ssh deploy@<ip-vps>
```

## Langkah 3 — Masukkan kode aplikasi

Pilih salah satu:

```sh
# Dari git (bila repo sudah ada di GitHub/GitLab privat Anda)
git clone <url-repo> /opt/pantau-akun-muse
cd /opt/pantau-akun-muse

# Atau dari arsip zip yang Anda unggah ke VPS
mkdir -p /opt/pantau-akun-muse
unzip pantau-akun-muse-app.zip -d /opt/pantau-akun-muse
cd /opt/pantau-akun-muse
```

## Langkah 4 — Buat secret di server

```sh
sh deploy/buat-secret.sh --domain pantau.contoh.id --email admin@contoh.id
```

Ini membuat `.env` dengan izin 600 berisi secret acak kuat dan pasangan
kunci Web Push. Secret tidak ditampilkan di layar. Menjalankannya lagi
aman: nilai lama dipertahankan, yang kosong saja diisi.

Bila kanal Telegram/email diinginkan, edit `.env` dan isi bagian
`TELEGRAM_*` atau `EMAIL_*`. Bila tidak, biarkan kosong.

## Langkah 5 — Deploy pertama + impor 24 akun

Unggah file ekspor akun (`ekspor-space-v1.json`) ke VPS, mis. ke
`/opt/pantau-akun-muse/ekspor-space-v1.json`, lalu:

```sh
sh deploy/deploy.sh --ekspor ekspor-space-v1.json
```

Script akan: memeriksa prasyarat, build image, snapshot database lama
(bila ada), migrasi, mengimpor 24 akun (hanya sekali; menjalankan ulang
tidak menggandakan), menyalakan aplikasi + sweep + Caddy, dan memeriksa
kesehatan. Bila healthcheck gagal dan ada versi sebelumnya, rollback
otomatis berjalan.

Setelah selesai, hapus file ekspor dari server atau simpan di tempat aman
di luar direktori aplikasi — isinya daftar email akun Anda.

## Langkah 6 — Buat admin pertama

Buka `https://pantau.contoh.id/setup` di browser. Isi nama, email, kata
sandi kuat (minimal 12 karakter), dan `SETUP_TOKEN` dari `.env` server
(lihat dengan `grep SETUP_TOKEN .env` di SSH, jangan kirim ke siapa pun).

Setelah admin terbuat, registrasi publik tertutup. Pengguna lain hanya
masuk lewat undangan dari halaman `/admin`.

Lalu di `/keamanan`: daftarkan passkey perangkat Anda dan aktifkan TOTP.
Simpan backup code di tempat aman.

## Langkah 7 — Aktifkan backup Litestream

1. Buat bucket khusus, mis. `pantau-akun-muse-backup`, dan kredensial
   yang hanya boleh membaca/menulis bucket itu.
2. Di server, salin contoh konfigurasi dan isi `.env`:

   ```sh
   cp litestream.yml.example litestream.yml
   nano .env   # isi LITESTREAM_BUCKET, REGION, ENDPOINT, ACCESS_KEY_ID, SECRET_ACCESS_KEY
   ```

   Untuk Cloudflare R2: `LITESTREAM_REGION=auto` dan
   `LITESTREAM_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`.
   Untuk AWS S3: region bucket Anda dan endpoint dikosongkan.
3. Nyalakan dan uji restore:

   ```sh
   docker compose --profile backup up -d
   sh deploy/restore-drill.sh
   ```

   Restore drill mengembalikan backup ke file sementara, memeriksa
   integritas dan hitung profil harus 24, lalu menghapus file uji.
   Ulangi sebulan sekali. Backup yang belum pernah di-restore dianggap
   tidak ada.

## Langkah 8 — Uji di perangkat nyata

Checklist paritas sebelum cutover penuh:

- [ ] `https://<domain>` terbuka dengan sertifikat valid, login admin bisa.
- [ ] Dashboard menampilkan **24/24 akun**, akun inti ada datanya, sisanya
      "Belum ada data kuota" sampai check-in pertama.
- [ ] Saringan Semua / Ada data / Belum ada data / Terhubung bekerja.
- [ ] Passkey terdaftar dan login passkey berhasil di HP.
- [ ] TOTP aktif dan login dengan kode TOTP berhasil.
- [ ] Notifikasi push diaktifkan di `/keamanan`, lalu alert uji terkirim
      (mis. buat token pairing satu akun dan kirim check-in kuota tinggi).
- [ ] Token pairing dibuat dari `/admin`, check-in pertama tampil di dashboard.
- [ ] `sh deploy/restore-drill.sh` lulus.
- [ ] `docker compose ps` semua sehat; `docker compose logs app` bersih.

## Update versi berikutnya

```sh
cd /opt/pantau-akun-muse
sh deploy/deploy.sh            # atau --arsip <file.zip> untuk arsip baru
```

Snapshot pra-deploy tersimpan di `backups/`, riwayat di
`backups/riwayat-deploy.txt`.

## Rollback manual

```sh
docker images pantau-akun-muse          # lihat tag versi yang ada
cat backups/riwayat-deploy.txt           # versi + snapshot tiap deploy
sh deploy/rollback.sh <tag-lama> backups/pra-deploy-<stamp>.db
```

Tanpa argumen snapshot, hanya image yang dikembalikan dan database tidak
disentuh. Migrasi dibuat backward-compatible satu langkah, jadi rollback
image saja biasanya cukup.

## Perintah validasi di VPS

Karena Docker tidak tersedia di mesin pengembangan, jalankan ini sekali
di VPS untuk membuktikan artefak deployment:

```sh
docker compose config -q && echo "compose valid"
docker compose run --rm caddy caddy validate --config /etc/caddy/Caddyfile
docker compose --profile backup run --rm litestream doctor -config /etc/litestream.yml
docker compose ps
curl -fsS https://<domain>/healthz
```

## Masalah umum

- **Sertifikat HTTPS tidak terbit** — DNS belum mengarah ke VPS, atau port
  80/443 tertutup firewall provider. Cek `docker compose logs caddy`.
- **Halaman "Sedang pemeliharaan"** — aplikasi down; cek
  `docker compose ps` dan `docker compose logs app`.
- **Login/passkey gagal** — `BETTER_AUTH_URL` di `.env` harus persis
  `https://<domain>`. Mengganti domain membatalkan passkey lama.
- **Push tidak sampai** — pastikan push diaktifkan di `/keamanan` pada
  perangkat itu dan `VAPID_*` terisi berpasangan. Mengganti kunci VAPID
  membatalkan subscription lama.
- **Disk penuh** — log container sudah dibatasi rotasi; periksa
  `backups/` dan hapus snapshot pra-deploy lama secara manual.
