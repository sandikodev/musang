# Musang Online — situs (branch `gh-pages`)

![Banner Musang Online](public/banner.svg)

**Muse you musti liat, Muse watcher.**

Branch orphan ini berisi situs landing + dokumentasi ringkas + komunitas
[Musang Online](https://github.com/sandikodev/musang), diterbitkan ke
<https://sandikodev.github.io/musang/>. Source aplikasi ada di branch `main`
repo yang sama; branch ini sengaja terpisah total (orphan) agar riwayat situs
tidak mencampuri riwayat aplikasi.

- Project: **Musang Online** oleh [sandikodev](https://sandikodev.github.io/)
- Identifier aplikasi: `dev.sandiko.musang`
- Wiki: <https://github.com/sandikodev/musang/wiki>
- Discussions: <https://github.com/sandikodev/musang/discussions>

## Stack

Astro (statis) + Tailwind CSS v4 + Biome, toolchain Bun saja — satu lockfile
`bun.lock`, tanpa lockfile manajer paket lain.

## Pengembangan

```sh
bun install
bun run dev      # server pengembangan lokal
bun run build    # build statis ke dist/
bun run preview  # pratinjau hasil build
bun run lint     # biome check .
```

`astro.config.mjs` memakai `site: "https://sandikodev.github.io"` dan
`base: "/musang"`, jadi semua tautan internal dan aset menghormati subpath
GitHub Pages tersebut.

## Deploy

Push ke branch `gh-pages` (atau jalankan manual lewat *workflow_dispatch*)
memicu `.github/workflows/pages.yml`: `bun install --frozen-lockfile`,
`bun run build`, lalu deploy `dist/` ke GitHub Pages.

Ini deploy **situs**, bukan release aplikasi. Release aplikasi Musang Online
hanya diterbitkan atas permintaan eksplisit maintainer lewat workflow-nya
sendiri di branch `main`; trial build percobaan tersedia di GitHub Actions.
