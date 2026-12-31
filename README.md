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
src/lib/site.ts   base path, tautan kanonik, FAQ, builder JSON-LD
src/lib/search.ts logika murni pencarian docs (+ search.test.ts, bun test)
tools/            gate statis dist (cek-dist.ts + gate.ts/gate.test.ts) + server dist Lighthouse
public/           robots.txt, llms.txt, llms-full.txt, manifest.webmanifest
src/pages/        index, docs, komunitas, 404 (URL tidak berubah)
public/brand/     aset brand resmi, disalin dari main (lihat Sinkronisasi)
```

Konten hidup di content collections, jadi menambah topik cukup menambah satu
file Markdown dengan frontmatter yang sama:

- `src/content/fitur/*.md` — kartu fitur di beranda (`title`, `icon`, `order`)
- `src/content/platform/*.md` — baris tabel platform di beranda (`title`, `order`); isi Markdown menjadi kolom keterangan tabel
- `src/content/docs/*.md` — seksi dokumentasi (`title`, `keywords`, `excerpt`,
  `order`); nama file menjadi anchor, misalnya `quickstart.md` →
  `/docs/#quickstart`. `keywords`/`excerpt` dipakai pencarian docs, yang juga
  mengindeks isi (`body`) tiap seksi dan mendukung tautan `?q=`
- `src/content/komunitas/*.md` — topik komunitas (`title`, `shortTitle`,
  `emoji`, `intro`, `order`); nama file menjadi anchor di `/komunitas/`

Skema tiap collection didefinisikan di `src/content.config.ts`; build gagal
bila frontmatter tidak sesuai skema.

## Sinkronisasi aset brand

Branch orphan ini tidak bisa mengimpor workspace `main`, jadi aset brand
disalin apa adanya dan harus tetap **identik byte-per-byte** dengan
`packages/brand/assets/` di branch `main`:

| Di situs ini                            | Sumber di main                                           |
| --------------------------------------- | -------------------------------------------------------- |
| `public/brand/logo.svg`                 | `packages/brand/assets/logo.svg`                         |
| `public/brand/mascot.svg`               | `packages/brand/assets/mascot.svg`                       |
| `public/brand/banner.png`               | `packages/brand/assets/banner.png`                       |
| `public/brand/demo.gif`                 | `packages/brand/assets/demo.gif`                         |
| `public/brand/social-preview.png`       | `packages/brand/assets/social-preview.png`               |
| `public/brand/screenshot-dashboard.png` | `packages/brand/assets/screenshot-dashboard.png`         |
| `public/favicon.svg`                    | `packages/brand/assets/logo.svg`                         |
| `public/apple-touch-icon.png`           | `apps/server/static/icon-192.png` (dihasilkan dari logo) |
| `public/icon-512.png`                   | `apps/server/static/icon-512.png`                        |
| `public/icon-maskable-512.png`          | `apps/server/static/icon-maskable-512.png`               |

Token warna `--brand-*` dan `--status-*` (termasuk varian `-gelap`) di
`src/styles/global.css` adalah salinan persis dari
`packages/brand/tokens.css` di main. Bila aset atau token di main berubah,
salin ulang file di atas dan samakan token, lalu buktikan dengan
`sha256sum` bahwa hash-nya sama sebelum commit. Jangan menggambar ulang
maskot atau logo di branch ini.

## Pengembangan

```sh
bun install --frozen-lockfile
bun run dev      # server pengembangan lokal
bun run verify   # biome check + bun test + build + gate statis dist
bun test         # unit test logika murni (pencarian docs + fungsi gate dist)
bun run preview  # pratinjau hasil build
bun run format   # biome check --write .
```

`astro.config.mjs` memakai `site: "https://sandikodev.github.io"` dan
`base: "/musang"`, jadi semua tautan internal dan aset menghormati subpath
GitHub Pages tersebut. URL yang sudah live — `/`, `/docs/`, `/komunitas/` —
dipertahankan; jangan memutus tautan Wiki, Discussions, dan repo.

## Deploy

Push ke branch `gh-pages` (atau jalankan manual lewat *workflow_dispatch*)
memicu satu workflow `.github/workflows/pages.yml` dengan jalur gate
berurutan: job `verify` (`bun install --frozen-lockfile` + `bun run verify`),
lalu job `lighthouse` (matrix mobile + desktop, `fail-fast: false` agar
keduanya selalu melaporkan hasil), lalu job `deploy` yang `needs` keduanya
— assertion Lighthouse accessibility/SEO yang gagal **memblokir deploy**.
Tiap job membangun ulang dari commit yang sama dan menjalankan verify, jadi
yang ter-deploy adalah build yang lolos gate dist sesudah Lighthouse lolos.
Semua action dipin ke SHA commit penuh dengan komentar versi; permission
workflow hanya `contents: read`, khusus job deploy ditambah `pages: write`
dan `id-token: write`. Branch ini dilindungi ruleset anti force-push dan
anti penghapusan; push biasa maintainer boleh, force-push tidak.

Ini deploy **situs**, bukan release aplikasi. Release aplikasi Musang Online
hanya diterbitkan atas permintaan eksplisit maintainer lewat workflow-nya
sendiri di branch `main`; trial build percobaan tersedia di GitHub Actions.

## SEO / AIO / GEO

- Title/description unik per halaman, canonical `https://sandikodev.github.io/musang/…`,
  satu `h1` per halaman, OG/Twitter lengkap, `lang="id"`, tanpa hreflang palsu
  (belum ada versi bahasa Inggris).
- `public/robots.txt` adalah **dokumentasi niat**, bukan pengendali crawler
  yang efektif: berkasnya berada di subpath `/musang/`, sedangkan crawler
  hanya membaca robots.txt di root origin (RFC 9309), yaitu
  `https://sandikodev.github.io/robots.txt`. Niatnya mengizinkan crawler umum
  dan crawler AI secara eksplisit (GPTBot, OAI-SearchBot, ChatGPT-User,
  ClaudeBot, Claude-User, PerplexityBot, Google-Extended, CCBot) karena situs
  ini publik dan open source; agar efektif, isinya perlu disalin ke repo root
  `sandikodev.github.io`. Yang efektif hari ini: `<link rel="sitemap">` di head
  tiap halaman mengumumkan sitemap.
- `public/llms.txt` dan `public/llms-full.txt` adalah ringkasan kurasi untuk
  LLM: entitas, fakta, status fitur/platform, tautan kanonik, tanggal update.
  Perbarui tanggal dan fakta di sana bersamaan dengan perubahan konten situs.
- JSON-LD: WebSite + Person (sandikodev) + SoftwareApplication + FAQPage di
  beranda (FAQ-nya terlihat di halaman, sumber sama di `src/lib/site.ts`),
  BreadcrumbList di docs/komunitas.
- `public/manifest.webmanifest` memakai logo resmi plus ikon PNG 192/512 dan
  maskable 512 (disalin identik dari `apps/server/static/` di main); favicon
  adalah logo resmi yang sama (`public/favicon.svg` identik dengan `logo.svg`
  brand).
- Hero beranda adalah mock dashboard HTML/CSS murni berlabel data contoh
  (ilustrasi), bukan GIF/screenshot berat; aset `demo.gif` dan
  `screenshot-dashboard.png` tetap di `public/brand/` hanya untuk sinkronisasi
  brand dengan main, tidak dirujuk hero.
- CSP meta sengaja **dilewati**: halaman docs memakai skrip inline (pencarian
  dan tombol salin), jadi `script-src 'self'` lewat meta akan merusaknya, dan
  meta CSP tidak mendukung semua direktif header. CSP yang benar perlu header
  dari hosting/root origin, bukan meta di subpath ini.

## Gate kualitas

`bun run verify` menjalankan Biome, `bun test`, build Astro, lalu gate statis
`tools/cek-dist.ts` yang memeriksa dist: llms/manifest/sitemap, robots sebagai
dokumentasi niat subpath (bukan klaim efektif), canonical + `og:url` persis per
halaman (404 tanpa keduanya), `<link rel="sitemap">`, validitas JSON-LD, title
unik, anchor lama dan id duplikat, alt + dimensi gambar, budget CSS per
halaman dan total gambar yang dirujuk beranda (< 200 KB; `<picture>`/srcset
dihitung satu pilihan), dan melaporkan ukuran HTML/CSS/JS/gambar per halaman.
Tiap `href`/`src`/kandidat `srcset` — kuotasi ganda, tunggal, maupun tanpa
kuotasi — di-resolve terhadap halaman asalnya (termasuk anchor same-page
`#...` dan href relatif `docs/`/`../`): tujuan internal wajib ada sebagai
berkas dist, fragment wajib ada sebagai `id` halaman tujuan, dan path yang
resolve keluar base `/musang` ditolak sebagai kebocoran base. Dimensi ikon
PNG di manifest dan `<link rel="apple-touch-icon">`/`rel="icon"` dibaca dari
header IHDR berkas aktual dan wajib persis `sizes` yang diklaim (`sizes="any"`
hanya untuk SVG). Logika parsing/resolusi murninya di `tools/gate.ts` dan
diuji `tools/gate.test.ts` lewat `bun test`.

Lighthouse CI adalah bagian jalur deploy di `.github/workflows/pages.yml`
(tidak ada workflow Lighthouse terpisah): job matrix mobile
(`.lighthouserc.json`) + desktop (`.lighthouserc.desktop.json`, preset
desktop) menjalankan treosh/lighthouse-ci-action (dipin SHA) terhadap build
lokal yang disajikan `tools/serve-dist.ts` di bawah base `/musang`, 3 run
untuk `/`, `/docs/`, `/komunitas/`. Assertion accessibility + SEO = error
(memblokir job deploy lewat `needs`), performance + best-practices + LCP +
CLS = warn. Hasil hanya artifact CI privat bernama `lighthouse-mobile` /
`lighthouse-desktop` (`temporaryPublicStorage: false`; action treosh tidak
punya input nama artifact, jadi pengunggahan memakai
`actions/upload-artifact` agar nama per matrix tidak bentrok).

Pengecualian tooling yang disengaja: Lighthouse CI adalah tooling Node/Chrome
yang hanya hidup di CI lewat action tersebut. Ia bukan dependensi situs —
`package.json` dan `bun.lock` tidak memuatnya, dan pengembangan situs tetap
Bun + Biome dengan satu lockfile `bun.lock`.
