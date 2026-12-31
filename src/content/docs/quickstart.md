---

title: "Quickstart self-host"
keywords: "docker bun setup token pairing undangan invite localhost vps caddy"
excerpt: "Self-host Musang Online dengan Docker quickstart atau lokal Bun, buat admin pertama, undang pengguna, pairing akun Muse."
order: 1
---

Cara tercepat mencoba Musang Online adalah Docker quickstart di komputermu sendiri, atau lokal dengan Bun. Keduanya teruji; produksi memakai stack Docker + Caddy di VPS kecil.

Docker quickstart, satu perintah dari root repo:

```sh
git clone https://github.com/sandikodev/musang.git
cd musang
sh deploy/buat-secret.sh && docker compose --env-file .env -f deploy/compose.quickstart.yaml up --build
```

Lalu buka `http://localhost:3000/setup` dan tempel `SETUP_TOKEN` dari berkas `.env` yang dibuat di mesinmu sendiri. Quickstart ini terikat localhost, tanpa HTTPS dan backup — untuk mencoba, bukan produksi.

Lokal dengan Bun juga bisa: `bun install --frozen-lockfile`, buat secret dengan `bun run server:secret`, migrasi dengan `bun run db:migrate`, lalu `bun run build` dan `bun run start`.

Setelah admin pertama terbuat, registrasi publik tertutup. Undang pengguna lain dari `/admin`, tambahkan profil akun Muse cukup dengan daftar email, lalu buat token pairing per profil agar tiap akun bisa check-in kuotanya sendiri. Musang tidak pernah meminta atau menyimpan password dan cookie akun Muse.

Untuk produksi, panduan lengkap VPS, backup Litestream, rollback, dan restore drill ada di `deploy/README.md` di repo. Profil Cloudflare Workers dan Vercel masih berupa template dan dokumentasi migrasi, belum diimplementasikan, jadi jangan mengandalkannya dulu.
