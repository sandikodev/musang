# Musang Online — situs (branch `gh-pages`)

![Banner Musang Online](public/brand/banner.png)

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

Project tidak resmi dan tidak berafiliasi dengan Meta.

## Stack

Astro (statis) + Tailwind CSS v4 + Biome, toolchain Bun saja — satu lockfile
`bun.lock`, tanpa lockfile manajer paket lain, dependensi dipin persis.

## Struktur

```text
src/components/   Header, Footer, Hero, kartu fitur/topik, CTA band
src/content/      content collections Markdown (lihat di bawah)
src/layouts/      Base.astro — SEO/OG/JSON-LD + header/footer
src/lib/site.ts   base path dan tautan kanonik
src/pages/        index, docs, komunitas, 404 (URL tidak berubah)
public/brand/     aset brand resmi, disalin dari main (lihat Sinkronisasi)
```

Konten hidup di content collections, jadi menambah topik cukup menambah satu
file Markdown dengan frontmatter yang sama:

- `src/content/fitur/*.md` — kartu fitur di beranda (`title`, `icon`, `order`)
- `src/content/platform/*.md` — kartu platform di beranda (`title`, `order`)
- `src/content/docs/*.md` — seksi dokumentasi (`title`, `order`); nama file
  menjadi anchor, misalnya `quickstart.md` → `/docs/#quickstart`
- `src/content/komunitas/*.md` — topik komunitas (`title`, `shortTitle`,
  `emoji`, `intro`, `order`); nama file menjadi anchor di `/komunitas/`

Skema tiap collection didefinisikan di `src/content.config.ts`; build gagal
bila frontmatter tidak sesuai skema.

## Sinkronisasi aset brand

Branch orphan ini tidak bisa mengimpor workspace `main`, jadi aset brand
disalin apa adanya dan harus tetap **identik byte-per-byte** dengan
`packages/brand/assets/` di branch `main`:

| Di situs ini                      | Sumber di main                                           |
| --------------------------------- | -------------------------------------------------------- |
| `public/brand/logo.svg`           | `packages/brand/assets/logo.svg`                         |
| `public/brand/mascot.svg`         | `packages/brand/assets/mascot.svg`                       |
| `public/brand/banner.png`         | `packages/brand/assets/banner.png`                       |
| `public/brand/demo.gif`           | `packages/brand/assets/demo.gif`                         |
| `public/brand/social-preview.png` | `packages/brand/assets/social-preview.png`               |
| `public/favicon.svg`              | `packages/brand/assets/logo.svg`                         |
| `public/apple-touch-icon.png`     | `apps/server/static/icon-192.png` (dihasilkan dari logo) |

Token warna `--brand-*` di `src/styles/global.css` adalah salinan persis dari
`packages/brand/tokens.css` di main. Bila aset atau token di main berubah,
salin ulang file di atas dan samakan token, lalu buktikan dengan
`sha256sum` bahwa hash-nya sama sebelum commit. Jangan menggambar ulang
maskot atau logo di branch ini.

## Pengembangan

```sh
bun install --frozen-lockfile
bun run dev      # server pengembangan lokal
bun run verify   # biome check + build statis ke dist/
bun run preview  # pratinjau hasil build
bun run format   # biome check --write .
```

`astro.config.mjs` memakai `site: "https://sandikodev.github.io"` dan
`base: "/musang"`, jadi semua tautan internal dan aset menghormati subpath
GitHub Pages tersebut. URL yang sudah live — `/`, `/docs/`, `/komunitas/` —
dipertahankan; jangan memutus tautan Wiki, Discussions, dan repo.

## Deploy

Push ke branch `gh-pages` (atau jalankan manual lewat *workflow_dispatch*)
memicu `.github/workflows/pages.yml`: `bun install --frozen-lockfile`,
`bun run build`, lalu deploy `dist/` ke GitHub Pages. Branch ini dilindungi
ruleset anti force-push dan anti penghapusan; push biasa maintainer boleh,
force-push tidak.

Ini deploy **situs**, bukan release aplikasi. Release aplikasi Musang Online
hanya diterbitkan atas permintaan eksplisit maintainer lewat workflow-nya
sendiri di branch `main`; trial build percobaan tersedia di GitHub Actions.
