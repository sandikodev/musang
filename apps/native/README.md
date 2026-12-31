# Native builds (Tauri 2): desktop + Android + iOS

Musang Online punya satu shell native untuk **Windows, macOS, Linux,
Android, dan iOS**, dibangun dengan [Tauri 2](https://v2.tauri.app/).
Shell-nya beranda tipis: pemilih instance Musang self-hosted plus daftar
**kamar akun Muse** (ADR 0009). Menambah kamar membuka muse.ai di
profil WebView kamar itu; kamu login sendiri di sana dan sesi tinggal di
perangkat. Server — dashboard, auth, data kuota, alert — tetap di
instance-mu; server Musang tidak pernah menerima kata sandi/cookie Muse.

Isolasi kamar per platform, apa adanya: Windows/macOS/iOS profil WebView
terpisah per kamar (`profile_identifier` Tauri 2.13); Linux direktori
data WebKitGTK terpisah per kamar; Android kamar di Activity WebView
tersendiri dengan profil AndroidX WebKit `MULTI_PROFILE` per kamar
(`apps/native/android-rooms/`) bila WebView sistem perangkat
mendukungnya, selain itu jatuh ke sesi bersama dan UI shell menyatakan
itu. Menghapus kamar menghapus profil/direktori datanya sejauh platform
mendukung. Build Android wajib menjalankan
`bun tools/check/patch-android-rooms.ts` setelah `tauri android init`
(workflow trial-build melakukannya) agar Kotlin kamar dan
`RoomActivity` masuk proyek `gen/`.

Keputusan dan sejarahnya: [ADR 0009](../../docs/adr/0009-kamar-akun-login-sederhana.md) (kamar akun), [ADR 0006](../../docs/adr/0006-tauri-2-desktop-mobile.md),
yang menggantikan bagian native [ADR 0005](../../docs/adr/0005-apk-switcher-agent-bridge.md)
(proposal Capacitor sebelumnya, diganti Tauri 2 pada 31 Desember 2026 agar
satu codebase mencakup desktop + mobile). Riset latar:
[`docs/architecture.md`](../../docs/architecture.md).

## Layout

```text
apps/native/
  src-tauri/    inti Rust (Tauri 2), tauri.conf.json, ikon,
                capabilities/ (core:default saja — lihat Keamanan)
  shell/        halaman pemilih instance statis; ini frontendDist Tauri,
                terbundel ke setiap build native
  src-tauri/gen/ proyek Android/Apple hasil `tauri android init` /
                `tauri ios init` — TIDAK ter-commit (gitignored); CI dan
                build lokal membuatnya ulang
```

Karena `gen/` dibuat ulang, kustomisasi native (manifest, entitlements,
konfigurasi signing) harus lewat `src-tauri/tauri.conf.json` atau langkah
patch terdokumentasi — jangan edit `gen/` dan berharap bertahan.

Identifier aplikasi **`dev.sandiko.musang`** bersifat **permanen**: itu
`applicationId` Android, bundle ID iOS/macOS, dan identitas aplikasi
Windows. Menggantinya setelah rilis publik akan mengyatimkan aplikasi
terpasang (tanpa update in-place), jadi tidak berubah.

## Batas keamanan

Halaman shell terbundel jalan di origin lokal; setelah instance atau
kamar dipilih, WebView menavigasi ke origin remote itu. Capabilities
Tauri (`src-tauri/capabilities/default.json`) hanya memberi
`core:default` ke window lokal dan sengaja **tanpa `remote.urls`** —
jadi halaman instance remote dan muse.ai **tidak mendapat akses
IPC/bridge native**. Perintah kamar Rust (`open_room`, `remove_room`,
`room_isolation_info`) hanya membuka/menghapus profil; tidak ada
perintah pembaca cookie. Pertahankan begitu: fitur native masa depan
hanya boleh diekspos ke shell terbundel, tidak pernah ke origin remote.

## Prasyarat

Pengembangan web hanya butuh Bun (lihat [CONTRIBUTING.md](../../CONTRIBUTING.md)).
Kerja native tambahan:

| Platform      | Prasyarat ekstra                                                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Semua native  | Bun 1.4.4, Rust stable (via `rustup`)                                                                                                  |
| Linux desktop | WebKitGTK + dependensi bundling (di bawah); Arch/Debian/Ubuntu didukung                                                                |
| Windows       | Microsoft C++ Build Tools, WebView2 (sudah ada di Windows terkini)                                                                     |
| macOS / iOS   | Xcode + command-line tools; build device iOS juga butuh akun developer Apple                                                           |
| Android       | Android Studio atau SDK command-line tools, SDK platform 36, build-tools 36.0.0, NDK 27, JDK 17; `ANDROID_HOME` + `NDK_HOME` terpasang |

Paket sistem Linux (Debian/Ubuntu):

```sh
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev \
  librsvg2-dev patchelf xdg-utils libssl-dev libgtk-3-dev \
  build-essential curl wget file libxdo-dev libfuse2 rpm
```

Di Arch pasang padanannya (`webkit2gtk-4.1`, `libappindicator-gtk3`,
`librsvg`, `patchelf`, `xdg-utils`, `openssl`, `gtk3`, `base-devel`,
`libxdo`, `fuse2`) — output AppImage jalan di Arch, Debian, dan Ubuntu.

## Kembangkan & build lokal

Semua perintah Tauri lewat Bun dari root repo (`@tauri-apps/cli` adalah
devDependency terpin di workspace ini):

```sh
bun install --frozen-lockfile

bun run native:dev        # jendela dev desktop dengan pemilih instance
bun run native:build      # bundle desktop untuk OS-mu
bun run native:tauri -- info   # diagnosis toolchain/prasyarat
```

Per platform (jalankan dari `apps/native/` atau lewat script root):

```sh
# Bundle desktop (pilih yang dihasilkan OS-mu)
bun x --bun tauri build --bundles nsis,msi          # Windows
bun x --bun tauri build --bundles app,dmg           # macOS
bun x --bun tauri build --bundles appimage,deb,rpm  # Linux

# Android (jalan pertama membuat src-tauri/gen/android)
bun x --bun tauri android init
bun x --bun tauri android dev
# APK test ramping: patch Gradle (R8 + shrink + arm64 + .so terkompresi +
# signing dari keystore.properties), lalu build profil release.
# keystore.properties menunjuk debug keystore lokalmu untuk sideload test;
# jangan commit file itu atau keystore apa pun.
bun run native:android-test-patch
bun run native:android -- --apk --aab --target aarch64
bun run check:apk-size -- <path-apk> 25

# iOS (macOS saja; jalan pertama membuat src-tauri/gen/apple)
bun x --bun tauri ios init
bun x --bun tauri ios dev
bun run native:ios -- --target aarch64-sim --debug --no-sign
bun run native:ios -- --target aarch64 --no-sign
```

Output bundle di `src-tauri/target/**/bundle/` (desktop),
`src-tauri/gen/android/app/build/outputs/` (Android), dan
`src-tauri/gen/apple/build/` (iOS).

## Trial build di CI (manual saja)

`.github/workflows/trial-build.yml` membangun semua platform di runner
GitHub agar kontributor tanpa Mac/Windows tetap bisa memverifikasi matriks
penuh: Windows NSIS+MSI; macOS universal `.app`+DMG ad-hoc signed; Linux
AppImage+`.deb`+`.rpm`; Android APK/AAB **profil release** (R8 + shrink
resources, ABI arm64-v8a, `.so` terkompresi) ditandatangani debug keystore
ephemeral standar Android agar bisa di-sideload untuk test; iOS simulator
`.app` (debug) + device `.app` (unsigned), di-zip.

APK Android sengaja **bukan debug build**: debug Rust membawa simbol DWARF
tanpa strip sehingga `.so`-nya saja pernah 111 MiB (APK test.1 total
118 MiB). Jalur test memakai profil release Cargo (`opt-level = "s"`, LTO,
`panic = "abort"`, `strip = true`) plus patch Gradle
`tools/check/patch-android-test.ts`, dan CI menegakkan gate ukuran APK
**25 MiB** (`tools/check/apk-size.ts`) beserta `apksigner verify`. Debug
keystore CI dibuat ephemeral per run dengan kredensial debug publik
Android — bukan keystore produksi, tidak bisa dipakai Play Store, dan
update in-place hanya dari APK bertanda tangan debug key yang sama.

Aturan, atas ketetapan pemilik:

- **Manual saja.** Satu-satunya trigger `workflow_dispatch` (tab Actions →
  _Trial Build (Tauri)_ → _Run workflow_), dengan pilihan `platform`
  (`all`/`desktop`/`android`/`ios`) dan label bebas opsional. Tidak ada
  yang dibangun per commit, push, tag, atau jadwal. CI reguler (`ci.yml`)
  terpisah dan tidak pernah membangun bundle native.
- **Hanya artifact.** Trial run mengunggah artifact workflow retensi
  **14 hari**. Tanpa tag, tanpa GitHub Release, tanpa publish ke store.
  Workflow jalan dengan `permissions: contents: read`.
- **Rilis resmi keputusan pemilik yang eksplisit dan terpisah** (tag +
  GitHub Release dan/atau store, dengan signing) — tidak pernah efek
  samping merge kode atau trial build.

Jadi saat ini **belum ada unduhan resmi**. Untuk mencoba aplikasi native,
build sendiri (di atas) atau minta maintainer menjalankan trial build.

## Signing: secret opsional untuk rilis resmi masa depan

Trial build sengaja unsigned/ad-hoc dan tidak membaca secret apa pun. Bila
pemilik menyetujui rilis resmi, material signing datang dari GitHub Secrets
(tidak pernah ter-commit; `.gitignore` sudah mencakup keystore dan
sertifikat). Nama yang dicadangkan: macOS `APPLE_CERTIFICATE`,
`APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`,
`APPLE_PASSWORD`, `APPLE_TEAM_ID` (atau API key App Store Connect);
Windows sertifikat code-signing; Android `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`;
iOS `APPLE_DEVELOPMENT_TEAM` + sertifikat distribusi/provisioning; updater
Tauri `TAURI_SIGNING_PRIVATE_KEY` + password-nya (bila plugin updater
diadopsi). Kehilangan keystore Android atau kunci privat updater berarti
aplikasi terpasang tidak bisa update in-place — backup offline sebelum
rilis resmi apa pun.

Arti "unsigned" per platform: Windows terinstal tapi SmartScreen
memperingatkan; macOS ad-hoc signed, Gatekeeper memblokir jalan pertama
(klik kanan → _Open_ untuk uji); Linux AppImage jalan di Arch/Debian/Ubuntu
(butuh FUSE atau `--appimage-extract-and-run`), `.deb`/`.rpm` terinstal
lokal tanpa update otomatis; Android APK test release-profile debug-signed
terinstal via sideload tapi ditolak Play; iOS simulator jalan di
Simulator, `.app` device unsigned tidak bisa diinstal di iPhone/iPad.

## Troubleshooting

- `bun run native:tauri -- info` mencetak versi Rust, Xcode/Android
  SDK/NDK, dan WebView terdeteksi — sertakan outputnya di laporan bug
  build native.
- Kegagalan init/build Android biasanya `ANDROID_HOME`/`NDK_HOME` atau
  JDK 17 hilang/tidak cocok; CI memin SDK platform 36, build-tools
  36.0.0, NDK 27.0.12077973 — cerminkan itu lokal.
- Proyek generate basi: hapus `src-tauri/gen/` dan jalankan ulang
  `tauri android init` / `tauri ios init`; memang dirancang dibuat ulang.
