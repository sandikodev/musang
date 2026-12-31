# Runbook

## Deploy pertama (butuh VPS + domain + secret dari pemilik)

1. DNS A/AAAA domain -> VPS; port 80/443 terbuka, port aplikasi tidak publik.
2. Di VPS: clone repo, salin `.env.example` ke `.env`, isi `DOMAIN`,
   `BETTER_AUTH_URL=https://<domain>`, `ORIGIN=https://<domain>`, dan secret acak kuat.
3. `docker compose up -d --build`
4. `docker compose exec app bun scripts/migrate.ts`
5. Impor ekspor Fase 0, buka `/setup`, buat admin pertama, lalu cabut/ganti SETUP_TOKEN.
6. Pasang systemd timer tiap menit (contoh di `deploy/systemd/`):
   `docker compose exec app bun scripts/sweep-alerts.ts` — satu job
   idempoten: evaluasi alert lalu kirim outbox (push/telegram/email) dengan
   retry backoff. Isi `VAPID_*` (buat dengan `bun run vapid:buat`) sebelum
   mengaktifkan push; mengganti kunci VAPID membatalkan subscription lama.
7. Aktifkan Litestream (profil `backup`) setelah bucket siap; uji restore.

## Backup & restore

- Litestream mereplikasi WAL kontinu ke object storage (retensi 30 hari).
- Uji restore bulanan: restore ke file sementara, `PRAGMA integrity_check`,
  hitung profil harus 24, lalu hapus file uji.
- Backup yang belum pernah di-restore dianggap tidak ada.

## Rollback

- Image sebelumnya + snapshot DB pra-deploy. Migrasi backward-compatible satu
  langkah membuat rollback container aman tanpa restore DB.

## Insiden umum

- `/readyz` 503: cek volume `/data`, izin file DB, log `docker compose logs app`.
- Check-in 401: token dicabut/kedaluwarsa, jam pengirim melenceng > 5 menit,
  atau tanda tangan salah. Rotasi token dengan `bun run token:buat`.
- Alert dobel: periksa index `alerts_active_dedupe`, dedupe-key outbox, dan log sweep.
- Push tidak sampai: cek status kanal/outbox di `/admin`, pastikan `VAPID_*`
  terisi berpasangan dan perangkat sudah subscribe di `/keamanan`.
  Subscription 404/410 otomatis dibersihkan sweep.
