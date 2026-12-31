# Arsitektur

Internet -> Caddy 2.11.9 (HTTPS otomatis) -> app Bun/adapter-bun -> SQLite WAL (/data/app.db)
app-data volume -> Litestream 0.5.21 (profil backup) -> S3/R2, retensi 30 hari
sidecar sweep (tiap menit) -> alerts + outbox per penerima/subscription -> push (WebCrypto RFC 8291/8292) / telegram / email webhook
/admin (role admin di server) -> undangan, token pairing, akses profil, audit, status outbox/backup
/keamanan -> passkey + TOTP (Better Auth) + subscribe push per perangkat

Produksi satu VPS kecil lewat Docker Compose: app tidak punya port publik,
hanya Caddy yang membuka 80/443. Image Bun/Caddy/Litestream dipin tag +
digest. Deploy, rollback, secret, dan restore drill ada di `deploy/`;
panduan pasang di `docs/deploy-vps.md`.

Arah dependensi ditegakkan dependency-cruiser:
routes -> application -> domain; ui tidak mengimpor server; domain murni.
Semua waktu disimpan epoch ms UTC; tampilan Asia/Jakarta di UI.
