# Build native (Tauri 2) — ringkasan Bahasa Indonesia

Versi lengkap berbahasa Inggris: [`native-builds.md`](native-builds.md).

Musang Online punya satu shell native untuk **Windows, macOS, Linux,
Android, dan iOS** berbasis [Tauri 2](https://v2.tauri.app/). Shell ini
hanya pemilih instance: masukkan URL instance Musang self-hosted Anda
sekali, aplikasi membuka instance itu. Server (dashboard, auth, data
kuota, alert) tetap di instance Anda; aplikasi native tidak menyimpan kata
sandi/cookie Muse dan tidak memegang data server sendiri. Identifier
aplikasi **`dev.sandiko.musang`** bersifat permanen (applicationId Android
dan bundle ID iOS/macOS) dan tidak akan diganti setelah rilis publik.

Struktur: `src-tauri/` (inti Rust, `tauri.conf.json`, ikon, capabilities
`core:default` saja tanpa `remote.urls` — halaman instance remote tidak
mendapat akses bridge native), `native-shell/` (halaman pemilih instance,
`frontendDist` yang dibundel), dan `src-tauri/gen/` (proyek Android/Apple
hasil `tauri android init` / `tauri ios init`, tidak di-commit dan dibuat
ulang oleh CI/build lokal).

## Prasyarat & perintah

Pengembangan web cukup Bun. Native butuh tambahan: Rust stable; Linux
butuh WebKitGTK dkk. (`libwebkit2gtk-4.1-dev libappindicator3-dev
librsvg2-dev patchelf xdg-utils libssl-dev libgtk-3-dev build-essential
curl wget file libxdo-dev libfuse2 rpm` di Debian/Ubuntu, padanannya di
Arch); macOS/iOS butuh Xcode; Android butuh SDK platform 36, build-tools
36.0.0, NDK 27, JDK 17, serta `ANDROID_HOME`/`NDK_HOME`.

```sh
bun install --frozen-lockfile
bun run tauri:dev        # jendela desktop untuk pengembangan
bun run tauri:build      # bundle desktop sesuai OS Anda
bun x --bun tauri android init && bun run tauri:android -- --debug --apk --target aarch64
bun x --bun tauri ios init && bun run tauri:ios -- --target aarch64-sim --debug --no-sign
bun run tauri -- info    # diagnosis toolchain
```

## Trial build CI: manual saja, artifact saja

Workflow `.github/workflows/trial-build.yml` hanya berjalan lewat
`workflow_dispatch` (tab Actions → _Trial Build (Tauri)_ → _Run workflow_,
pilihan platform `all`/`desktop`/`android`/`ios` + label opsional), atas
permintaan eksplisit pemilik. Tidak ada trigger push/tag/jadwal. Hasilnya
hanya artifact uji (retensi 14 hari): NSIS+MSI (Windows), `.app` universal
dan DMG ad-hoc (macOS), AppImage+deb+rpm (Linux), APK debug + APK/AAB
release unsigned (Android), `.app` simulator + device unsigned (iOS).
Workflow ini **tidak membuat tag, GitHub Release, atau publish ke store**.

Release resmi (tag + GitHub Release dan/atau store, dengan signing) hanya
terjadi atas permintaan eksplisit pemilik — bukan efek samping merge atau
trial build. Saat ini belum ada unduhan resmi: build sendiri, atau minta
pemilik menjalankan trial build.

## Batas unsigned

- **Windows:** bisa diinstal, SmartScreen memberi peringatan.
- **macOS:** ad-hoc, belum dinotarisasi; Gatekeeper memblokir buka pertama
  (klik kanan → _Open_ untuk uji).
- **Linux:** AppImage jalan di Arch/Debian/Ubuntu (butuh FUSE atau
  `--appimage-extract-and-run`); deb/rpm tanpa repo bertanda tangan.
- **Android:** APK debug bisa diinstal untuk uji; APK/AAB release unsigned
  tidak bisa diinstal/diunggah ke Play sampai ditandatangani keystore
  pemilik.
- **iOS:** `.app` simulator jalan di Simulator; `.app` device unsigned
  tidak bisa diinstal di iPhone/iPad tanpa akun developer Apple +
  signing/provisioning (TestFlight/App Store).

Signing untuk release resmi nanti memakai GitHub Secrets (Apple/Windows/
Android/iOS/updater) — daftar nama secret-nya ada di
[`native-builds.md`](native-builds.md#signing-optional-secrets-for-a-future-official-release).
Trial build tidak membaca secret apa pun.
