# ADR 0007 — Struktur monorepo: apps/, packages/, deploy/, tools/, config/

Status: diterima (31 Desember 2026); bagian "tidak ada `packages/core`"
digantikan ADR 0008 dan ekstraksi core 31 Desember 2026.

## Konteks

Root repo menumpuk 38 entri ter-commit: kode server, shell native, aset
brand, file deploy, script campuran, dan belasan file konfigurasi alat.
Kontributor baru harus menebak mana milik siapa, dan dokumentasi operasional
terduplikasi dalam dua bahasa sampai basi. Perilaku aplikasi tidak boleh
berubah; ini murni penataan.

## Keputusan

Bun workspaces (`apps/*`, `packages/*`), satu `bun.lock` di root, script
root mendelegasikan (`dev`/`build`/`start`/`test`/`verify` tetap jalan dari
root; nama script terkelompok Inggris `server:`/`native:`/`brand:`/`db:`/
`check:`):

- `apps/server/` — SvelteKit+Bun (`@musang/server`): `src`, `static`,
  `drizzle`, `scripts` operasional, `vite.config.ts`, `tsconfig.json`,
  `.env.example`, `package.json` sendiri.
- `apps/native/` — Tauri 2 (`@musang/native`): `src-tauri/` + `shell/`
  (frontendDist), `package.json` sendiri untuk Tauri CLI. Identifier tetap
  `dev.sandiko.musang`.
- `packages/brand/` — `@musang/brand`: aset, `tokens.css` satu sumber
  token desain, generator aset. Python+Pillow terisolasi di sini karena
  render PNG/GIF deterministik tidak punya padanan Bun setara tanpa
  dependensi gambar; ia tidak ikut build aplikasi.
- `deploy/` — semua artefak deploy: Dockerfile, compose (+quickstart),
  Caddyfile, contoh Litestream, script VPS, systemd, template
  Cloudflare/Vercel, dan README operasional. Build context tetap root repo
  (`dockerfile: deploy/Dockerfile`); `.env` tetap di root sehingga compose
  selalu dipanggil `--env-file .env -f deploy/compose.yaml`.
- `tools/` — perkakas dev/check (`tools/dev`, `tools/check`); test tinggal
  dekat kodenya (`deploy/deploy.test.ts`,
  `apps/native/shell/instance-url.test.ts`, `tools/dev/preview-tunnel.test.ts`).
- `config/` — knip, dependency-cruiser, gitleaks (semua mendukung path
  eksplisit). Renovate ke `.github/renovate.json`; mise ke
  `.config/mise/config.toml` dan lefthook ke `.config/lefthook.yml`
  (keduanya lokasi yang didukung resmi alatnya).
- `docs/` hanya arsitektur kanonik + ADR + indeks; panduan operasional
  pindah ke samping kodenya (`deploy/README.md`, `apps/native/README.md`,
  `packages/brand/README.md`), duplikat EN/ID dihapus.

**Tidak ada `packages/core`.** Domain (`apps/server/src/lib/domain/`) hanya
dipakai server; mengekstraknya jadi paket sekarang hanya menambah permukaan
API dan versi tanpa konsumen kedua. Bila shell native atau klien lain
benar-benar berbagi logika domain, ekstraksi dilakukan saat itu dengan
konsumen nyata sebagai penentu batasnya.

Sisa root hanya yang wajib di sana (dijelaskan satu per satu di
CONTRIBUTING): manifest workspace + `bun.lock`/`bunfig.toml`, `biome.json`,
`.gitignore`, `.dockerignore` (Docker hanya membacanya dari akar konteks
build), `.editorconfig` (`root = true`), `.gitleaksignore` (gitleaks
mencarinya di root sumber pindai), `.github/`, `.config/`, dan dokumen
komunitas GitHub (README, CONTRIBUTING, CHANGELOG, SECURITY,
CODE_OF_CONDUCT, LICENSE).

Path relatif yang tadinya bergantung cwd dibuat eksplisit: direktori
migrasi dicari relatif file migrator, dan `DATABASE_PATH` relatif dijangkar
ke root repo (folder berisi `bun.lock`) agar `./data/app.db` berarti sama
dari folder mana pun — termasuk image Docker yang mencerminkan layout repo
di `/app/apps/server/...`.

## Konsekuensi

Root menyusut dari 38 entri ter-commit menjadi belasan yang semuanya
beralasan. Harga yang dibayar: perintah compose lebih panjang (dimitigasi
script `deploy/*.sh`), dan instalasi VPS lama perlu `deploy/litestream.yml`
(script deploy menyalin dari lokasi lama otomatis). Trial build native
tetap manual-only; tidak ada perubahan perilaku aplikasi, skema, atau API.
