# Arsitektur

Internet -> Caddy (HTTPS) -> Bun/adapter-bun -> SQLite WAL (/data/app.db) -> Litestream -> object storage
systemd timer -> sweep-alerts -> alerts + outbox per penerima/subscription -> push (WebCrypto RFC 8291/8292) / telegram / email webhook
/admin (role admin di server) -> undangan, token pairing, akses profil, audit, status outbox/backup
/keamanan -> passkey + TOTP (Better Auth) + subscribe push per perangkat

Arah dependensi ditegakkan dependency-cruiser:
routes -> application -> domain; ui tidak mengimpor server; domain murni.
Semua waktu disimpan epoch ms UTC; tampilan Asia/Jakarta di UI.
