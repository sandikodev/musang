# Arsitektur

Internet -> Caddy (HTTPS) -> Bun/adapter-bun -> SQLite WAL (/data/app.db) -> Litestream -> object storage
systemd timer -> sweep-alerts -> alerts + outbox (in-app/push)

Arah dependensi ditegakkan dependency-cruiser:
routes -> application -> domain; ui tidak mengimpor server; domain murni.
Semua waktu disimpan epoch ms UTC; tampilan Asia/Jakarta di UI.
