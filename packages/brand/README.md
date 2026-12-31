# @musang/brand — aset & token desain Musang Online

Satu sumber untuk identitas visual: aset di `assets/`, token warna/font di
[`tokens.css`](tokens.css), generator di `scripts/`.

## Isi

| File                              | Dipakai untuk                                                       |
| --------------------------------- | ------------------------------------------------------------------- |
| `assets/banner.png`               | Banner README                                                       |
| `assets/logo.svg`                 | Logo (maskot dalam ubin hijau malam + busur kuota)                  |
| `assets/mascot.svg`               | Maskot musang penjaga malam                                         |
| `assets/demo.gif`                 | Demo singkat dashboard (README)                                     |
| `assets/screenshot-dashboard.png` | Tangkapan layar dashboard (README)                                  |
| `assets/social-preview.png`       | Social preview GitHub (unggah manual di Settings)                   |
| `tokens.css`                      | Token desain: palet `--brand-*`, status `--status-*`, `--font-sans` |

Ikon PWA/favicon server (`apps/server/static/icon*.png`, `favicon.ico`,
`icon.svg`) juga dihasilkan generator yang sama, tapi tinggal di server
karena disajikan sebagai aset statis aplikasi.

## Token: satu sumber

`tokens.css` adalah satu-satunya tempat warna brand didefinisikan:

- Server mengimpornya lewat workspace (`@import "@musang/brand/tokens.css"`
  di `apps/server/src/app.css`) dan memetakannya ke tema Tailwind.
- Generator aset membaca palet `--brand-*` dari file ini, jadi
  logo/maskot/banner tidak bisa melenceng dari token.
- Shell native (`apps/native/shell/shell.css`) halaman statis tanpa build
  step, jadi ia menyalin nilai token yang dipakainya manual — bila token
  berubah, samakan salinan di sana. `apps/native/shell/logo.svg` juga
  salinan identik byte-per-byte dari `assets/logo.svg` (cek dengan
  `cmp packages/brand/assets/logo.svg apps/native/shell/logo.svg`) dan
  `theme-color` shell sama dengan server (`--brand-ink`).
- Header dan login server mengimpor `assets/logo.svg` langsung lewat
  workspace (`@musang/brand/assets/logo.svg`), tanpa salinan.

Jangan mendefinisikan ulang warna brand di tempat lain.

## Regenerasi aset

```sh
bun run brand:assets   # semua aset (logo, maskot, banner, social, screenshot, GIF, ikon)
bun run brand:icons    # favicon + ikon PWA saja
```

Generatornya Python 3 + Pillow (`scripts/buat-aset-oss.py`), terisolasi di
paket ini: render PNG/GIF deterministik dengan supersampling dan geometri
vektor yang sama untuk SVG + PNG tidak punya padanan setara di Bun tanpa
dependensi gambar tambahan, dan aset hanya diregenerasi saat maskot/palet
berubah — bukan bagian dari build aplikasi. Butuh font Noto Sans (fallback
DejaVu Sans). Semua data demo di aset fiktif (`example.com`); tidak ada
acak, output deterministik untuk input yang sama.
