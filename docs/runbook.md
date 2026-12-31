# Runbook

Panduan pasang dari nol: `docs/deploy-vps.md`. Dokumen ini untuk operasi
sehari-hari dan cutover.

## Operasi sehari-hari

```sh
cd /opt/pantau-akun-muse
docker compose ps                 # status + kesehatan container
docker compose logs -f app        # log aplikasi
docker compose logs -f sweep      # log sweep alert/outbox
sh deploy/deploy.sh               # update versi (snapshot + migrasi + healthcheck)
sh deploy/restore-drill.sh        # uji restore backup (sebulan sekali)
```

Sweep berjalan sebagai sidecar compose tiap menit: evaluasi alert lalu
kirim outbox (push/telegram/email) dengan retry backoff. Contoh systemd
timer di `deploy/systemd/` adalah alternatif — jangan jalankan keduanya.

## Backup & restore

- Litestream 0.5.21 mereplikasi WAL kontinu ke S3/R2, snapshot harian,
  retensi 30 hari (`snapshot.retention: 720h` di `litestream.yml`).
- Aktifkan: isi `litestream.yml` + `LITESTREAM_*` di `.env`, lalu
  `docker compose --profile backup up -d`.
- Uji restore bulanan: `sh deploy/restore-drill.sh` — restore ke file
  sementara, `integrity_check`, profil harus 24, file uji dihapus.
- Backup yang belum pernah di-restore dianggap tidak ada.
- Snapshot pra-deploy ada di `backups/`; hapus yang lama secara berkala.

## Cutover Fase 5–6

Fase 5 (staging/paritas) selesai bila checklist di `docs/deploy-vps.md`
langkah 8 lulus semua, termasuk passkey + push di perangkat nyata dan
restore drill.

Fase 6 (cutover):

1. Umumkan freeze: Space lama berhenti diubah (read-only), tidak ada
   check-in baru ke Space.
2. Ekspor final dari Space, impor ke VPS dengan
   `sh deploy/deploy.sh --ekspor <ekspor-final.json> --impor-ulang`
   (impor idempoten; profil yang sama tidak digandakan).
3. Rotasi semua token pairing dari `/admin`; token lama Space tidak dibawa.
4. Pastikan backup Litestream aktif dan restore drill lulus.
5. Pantau 24–72 jam: `docker compose ps`, log app/sweep, alert masuk,
   check-in akun tampil, outbox tidak menumpuk.
6. Space lama tetap ada sebagai fallback read-only selama masa pantau.

Kriteria rollback cutover (putuskan sebelum mulai): healthcheck publik
gagal > 15 menit, check-in gagal berulang, alert dobel, atau data profil
tidak lengkap 24/24. Rollback: kembali memakai Space sebagai sumber
kebenaran, ekspor check-in yang sempat masuk ke VPS, dan perbaiki di
staging — jangan utak-atik produksi sambil panik.

## Rollback versi

- Otomatis: `deploy/deploy.sh` rollback ke image + snapshot pra-deploy
  bila healthcheck gagal.
- Manual: `sh deploy/rollback.sh <tag-lama> [backups/pra-deploy-<stamp>.db]`.
- Migrasi backward-compatible satu langkah membuat rollback image saja
  biasanya aman tanpa restore database.

## Insiden umum

- `/readyz` 503: cek volume `app-data`, izin file DB, `docker compose logs app`.
- Halaman "Sedang pemeliharaan": app down, Caddy sehat. Cek `docker compose ps`.
- Sertifikat tidak terbit: DNS/port 80/443. Cek `docker compose logs caddy`.
- Check-in 401: token dicabut/kedaluwarsa, jam pengirim melenceng > 5 menit,
  atau tanda tangan salah. Rotasi token dari `/admin`.
- Alert dobel: periksa index `alerts_active_dedupe`, dedupe-key outbox, log sweep.
- Push tidak sampai: cek status kanal/outbox di `/admin`, `VAPID_*`
  berpasangan, perangkat sudah subscribe di `/keamanan`. Subscription
  404/410 otomatis dibersihkan sweep.
- Backup berhenti: `docker compose logs litestream`, periksa kredensial
  bucket dan `litestream doctor -config /etc/litestream.yml`.
