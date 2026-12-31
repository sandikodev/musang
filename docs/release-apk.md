# Release APK Android (manual saja)

> **English summary:** The Android app is a Capacitor 8 shell around a small
> instance-picker page (`mobile/`). The Musang server keeps running on each
> user's self-hosted instance; the APK only asks for that instance's URL once
> and opens it in a WebView. Releases are **manual only**: the
> `Release APK` workflow runs exclusively via `workflow_dispatch` (Actions tab
> → _Release APK_ → _Run workflow_ → version + channel). Nothing is built,
> tagged, or released on push. Signed builds need four repository secrets
> (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
> `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`); without them the workflow
> produces a debug APK plus unsigned release artifacts and warns loudly.
> Never send keystore secrets through chat — set them in GitHub Settings.

## Keputusan arsitektur

Server Musang adalah proses Bun + SQLite di instance self-hosted pengguna
(VPS/Docker/LAN). APK **bukan** server dan tidak membundel aplikasi web
SvelteKit (yang butuh server untuk auth, database, dan pairing). APK adalah
shell tipis:

1. `mobile/` — halaman pemilih instance (HTML/CSS/JS polos, tanpa bundler).
   Pengguna memasukkan URL instance-nya sekali; URL disimpan di
   `localStorage` origin lokal Capacitor, lalu WebView menavigasi ke instance
   itu. Login, cookie sesi, dan semua fitur berjalan persis seperti di
   browser, dilayani instance pengguna sendiri.
2. Capacitor 8 membungkus shell itu (`capacitor.config.ts`, proyek native di
   `android/`, applicationId `id.aksesekolah.musang`). Plugin native sengaja
   minimal: `@capacitor/app` (deep link) dan `@capacitor/splash-screen`.
3. Ikon launcher + splash digenerate dari ikon PWA yang sudah ada:
   `python3 scripts/buat-ikon-android.py` (Pillow, mengikuti preseden
   `scripts/buat-aset-oss.py`).

### Kenapa bukan TWA?

Trusted Web Activity memang lebih ringan, tetapi terikat **satu domain** per
APK (Digital Asset Links `/.well-known/assetlinks.json` di domain instance).
Karena tiap pengguna self-host di domain berbeda, TWA berarti tiap pengguna
membangun APK sendiri — tidak ada satu APK generik untuk semua. Capacitor
memungkinkan pemilih instance saat runtime dalam satu APK. TWA tetap masuk
akal bila suatu hari ada instance publik resmi dengan domain tetap.

### Konsekuensi keamanan yang disadari

Karena host instance tidak diketahui saat build, `server.allowNavigation`
di `capacitor.config.ts` adalah wildcard `['*']`. Artinya halaman instance
yang dimuat mendapat akses bridge Capacitor. Mitigasinya:

- Plugin native hanya App + SplashScreen — tidak ada filesystem, kamera,
  kontak, atau storage sensitif yang bisa disalahgunakan halaman jahat.
  **Jangan menambah plugin berkuasa besar tanpa meninjau ulang keputusan
  ini.**
- Shell hanya membuka URL yang diketik pengguna, atau yang datang dari deep
  link `musang://instance?url=…` **setelah** pengguna menekan
  "Simpan & buka" (deep link hanya mengisi form, tidak pernah menyimpan
  diam-diam). Tetap: hanya masukkan instance yang kamu percaya.
- URL berusername/password dan skema selain `http(s)` ditolak
  (`mobile/instance-url.js`, diuji di `scripts/mobile-shell.test.ts`).
- HTTP non-localhost diperingatkan di shell (instance LAN/Tailscale boleh
  HTTP, tetapi login/cookie tidak terenkripsi). Untuk akses publik pakai
  HTTPS.
- `android:allowBackup="false"` — URL instance dan cookie sesi tidak ikut
  backup cloud Android.

### Batasan yang diketahui

- **Passkey/WebAuthn** di WebView Android umumnya tidak bekerja seperti di
  browser (butuh integrasi Credential Manager + Digital Asset Links per
  domain instance). Login password tetap jalan; passkey pakai browser/PWA.
- **Push notification native belum ada.** Web Push PWA tidak berjalan di
  WebView, dan FCM butuh proyek Firebase + `google-services.json` per
  pemilik aplikasi — tidak cocok untuk APK generik self-hosted. Alert tetap
  tersedia lewat PWA/browser dan kanal alert instance.
- Ganti instance: tombol **Ganti instance** saat layar "Membuka…" tampil,
  deep link `musang://ganti`, atau hapus data aplikasi di pengaturan Android.

### Konvensi repo tetap bersih

- Dependensi `@capacitor/*` dipasang lewat Bun dan terkunci di `bun.lock`
  saja; tidak ada lockfile manajer paket lain.
- Capacitor CLI dijalankan di bawah Bun:
  `bun --bun ./node_modules/@capacitor/cli/bin/capacitor …`
  (script `apk:sync`). Terbukti jalan lokal untuk `cap add android` dan
  `cap sync android` dengan Capacitor 8.7.2.
- Folder `android/` hasil generate **di-commit** (kecil, ±450 KB) supaya
  signing, manifest, ikon, dan versi bisa ditinjau di diff. Artefak hasil
  sync (`assets/public`, `capacitor.config.json`, plugin Cordova) tetap
  ter-ignore oleh `android/.gitignore`.
- `android/` dikecualikan dari Biome; `mobile/` dan `capacitor.config.ts`
  masuk cakupan `scripts/cek-larangan.ts`.

## Cara memicu release (manual, satu-satunya jalan)

Release **tidak pernah otomatis**: tidak ada trigger push, tag, maupun
jadwal di `.github/workflows/release-apk.yml`. CI biasa per push tetap jalan
lewat `ci.yml` dan tidak menghasilkan APK/tag/Release.

1. Buka repo di GitHub → tab **Actions** → workflow **Release APK**.
2. Klik **Run workflow**.
3. Isi:
   - **version** — format `X.Y.Z`, mis. `0.1.0`. Tag yang dibuat `v0.1.0`,
     `versionCode` dihitung `X*10000 + Y*100 + Z` (minor/patch ≤ 99).
     Versi harus naik dari rilis sebelumnya; Release yang sudah ada tidak
     ditimpa (workflow gagal bila tag sudah ada).
   - **channel** — `release` (APK + AAB) atau `debug` (APK debug saja,
     untuk pengujian).
   - **publish_release** — centang untuk membuat tag + GitHub Release dari
     run ini. Hilangkan centang untuk uji artifact saja (tanpa tag/Release).
4. Workflow menjalankan quality gates (`bun run verify`), sinkronisasi
   Capacitor, lalu build Gradle dengan JDK 21 + Android SDK 36.
5. Hasil selalu tersedia sebagai **artifact** run (30 hari) berisi APK/AAB,
   `SHA256SUMS.txt`, dan catatan rilis; ringkasan run menampilkan versi,
   channel, dan status signed/unsigned. Bila `publish_release` aktif, job
   terpisah (satu-satunya dengan izin `contents: write`) membuat GitHub
   Release dari artifact tersebut.

Mode build ditentukan channel + secrets:

| Channel   | Secrets keystore      | Hasil                                                                                                                      |
| --------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `release` | keempatnya ada        | APK + AAB **signed**                                                                                                       |
| `release` | tidak ada sama sekali | APK debug (bisa diinstal untuk uji) + APK/AAB release **unsigned**, peringatan di ringkasan, Release ditandai _prerelease_ |
| `release` | sebagian              | workflow **gagal** dengan pesan secret mana yang kurang                                                                    |
| `debug`   | apa pun               | APK debug saja, Release ditandai _prerelease_                                                                              |

## Secrets signing (diatur pemilik repo, sekali saja)

Tanpa secrets, rilis tidak tertandatangani dan tidak bisa didistribusikan
serius. Pemilik repo membuat keystore **di mesinnya sendiri** dan menyimpan
empat secret di GitHub: repo → **Settings** → **Secrets and variables** →
**Actions** → **New repository secret**.

> **Jangan pernah mengirim keystore, password, atau secret lewat chat** —
> termasuk ke asisten AI. Secret hanya dimasukkan langsung di halaman
> Settings GitHub. Keystore yang hilang berarti tidak bisa lagi menerbitkan
> update dengan identitas yang sama (terutama fatal di Play Store); simpan
> cadangan keystore + password di password manager.

Buat keystore (butuh JDK; `keytool` satu paket dengan JDK 21):

```sh
keytool -genkeypair -v \
  -keystore musang-release.jks \
  -alias musang \
  -keyalg RSA -keysize 2048 -validity 10000
```

Encode ke base64 satu baris untuk secret `ANDROID_KEYSTORE_BASE64`:

```sh
# Linux
base64 -w0 musang-release.jks > musang-release.jks.b64
# macOS
base64 -i musang-release.jks -o musang-release.jks.b64
```

Empat secret yang harus dibuat:

| Secret                      | Isi                                                  |
| --------------------------- | ---------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | isi file `.b64` di atas                              |
| `ANDROID_KEYSTORE_PASSWORD` | password keystore                                    |
| `ANDROID_KEY_ALIAS`         | alias kunci, mis. `musang`                           |
| `ANDROID_KEY_PASSWORD`      | password kunci (boleh sama dengan password keystore) |

Workflow men-decode keystore ke direktori temporer runner (mode `600`),
meneruskannya ke Gradle lewat environment (`MUSANG_ANDROID_*`, dibaca
`android/app/build.gradle`), dan tidak pernah meng-commit atau mengunggahnya
sebagai artifact.

## APK vs AAB, sideload vs Play Store

- **APK** (`.apk`) — paket yang bisa langsung diinstal di perangkat
  (_sideload_): unduh dari GitHub Release, izinkan instalasi dari sumber
  tersebut di Android, lalu instal. Cocok untuk distribusi mandiri proyek
  open source ini. APK release **unsigned tidak bisa diinstal**; APK debug
  bisa, tetapi hanya untuk pengujian.
- **AAB** (`.aab`, Android App Bundle) — format unggahan **Google Play
  Store**; tidak bisa diinstal langsung. Play yang membuat APK per perangkat
  dari AAB. AAB harus signed dengan keystore yang sama selamanya, dan
  applicationId `id.aksesekolah.musang` bersifat permanen sekali terbit di
  Play — pastikan nama itu final sebelum unggahan pertama.
- Verifikasi unduhan dengan `SHA256SUMS.txt` di Release yang sama:
  `sha256sum -c SHA256SUMS.txt`.

## Build lokal (opsional)

Butuh Bun ≥ 1.4, JDK 21, dan Android SDK (platform 36) — mis. lewat Android
Studio. Dari root repo:

```sh
bun install --frozen-lockfile
bun run apk:sync     # sinkronkan mobile/ + config ke android/
bun run apk:debug    # APK debug: android/app/build/outputs/apk/debug/
bun run apk:release  # APK+AAB release (signed bila env MUSANG_ANDROID_* diisi)
```

Signing lokal memakai environment yang sama dengan workflow:
`MUSANG_ANDROID_KEYSTORE_PATH`, `MUSANG_ANDROID_KEYSTORE_PASSWORD`,
`MUSANG_ANDROID_KEY_ALIAS`, `MUSANG_ANDROID_KEY_PASSWORD`, plus opsional
`MUSANG_VERSION_NAME` / `MUSANG_VERSION_CODE`.
