# ADR 0006 — Tauri 2 untuk desktop + mobile, menggantikan Capacitor

Status: diterima (keputusan pemilik, 31 Desember 2026).
Menggantikan (supersede) bagian native/APK dari
[ADR 0005](0005-apk-switcher-agent-bridge.md) — poin 1, 2, dan 6 ADR 0005
tidak lagi berlaku. Poin 3–5 ADR 0005 (switcher tanpa kustodi sesi, agent
bridge mailbox, push) tetap diterima apa adanya. Panduan build:
[`../../apps/native/README.md`](../../apps/native/README.md).

Konteks: ADR 0005 mengusulkan APK Android berbasis Capacitor. Pemilik
memutuskan aplikasi native harus mencakup **desktop native
Windows/macOS/Linux (AppImage untuk Arch/Debian/Ubuntu) sekaligus mobile
Android/iOS** dari satu codebase, supaya siapa pun bisa testing dan
berkontribusi di platformnya masing-masing. Capacitor tidak punya jalur
desktop; Tauri 2 mencakup kelima platform dengan satu inti Rust + WebView
sistem, dan CLI-nya biner Rust sehingga pengecualian Node.js yang
diperlukan Capacitor hilang sama sekali.

Keputusan:

1. **Shell native: Tauri 2** (`apps/native/src-tauri/`, `@tauri-apps/cli` terpin
   sebagai devDependency, dijalankan via `bun x --bun tauri …`). Frontend
   yang dibundel adalah shell pemilih instance statis di `apps/native/shell/`
   (`frontendDist`); server Musang tetap berjalan di instance self-hosted
   pengguna. Identifier permanen: **`dev.sandiko.musang`**.
2. **Batas keamanan dipertahankan:** capabilities hanya `core:default`
   untuk window lokal, **tanpa `remote.urls`** — halaman instance remote
   yang dimuat WebView tidak mendapat akses IPC/bridge native. Fitur
   native masa depan (secure storage, biometrik, notifikasi) hanya boleh
   diekspos ke shell terbundel, tidak pernah ke origin remote. Larangan
   kustodi password/cookie muse.ai (ADR 0002/0005 poin 3) tidak berubah.
3. **Proyek platform tidak di-commit:** `apps/native/src-tauri/gen/` (hasil
   `tauri android init` / `tauri ios init`) di-gitignore dan dibuat ulang
   oleh CI/build lokal. Kustomisasi native lewat `tauri.conf.json` atau
   langkah patch terdokumentasi, bukan edit `gen/`.
4. **Trial build manual saja, artifact saja:** workflow
   `.github/workflows/trial-build.yml` hanya `workflow_dispatch` (pilihan
   platform `all`/`desktop`/`android`/`ios`), `permissions:
   contents: read`, artifact retensi 14 hari, **tanpa tag/GitHub
   Release/publish**. Release resmi (bertanda tangan, tag + Release/store)
   hanya atas permintaan eksplisit pemilik, sebagai keputusan terpisah.
5. **Konvensi bersih utuh:** Bun satu-satunya runtime/package manager/
   script runner, Biome satu-satunya formatter/linter. Rust adalah
   toolchain native tambahan yang disadari (bukan pengganti Bun); tidak
   ada Node.js/npm di jalur mana pun.

Konsekuensi yang diterima: matriks perawatan Rust + NDK/Gradle (Android)
dan Xcode (iOS) lebih berat daripada Capacitor untuk mobile saja, dan
plugin native (push FCM, passkey, secure storage) sebagian harus dibangun
sendiri — ditukar dengan cakupan desktop+mobile satu codebase dan
hilangnya pengecualian Node. Build trial bersifat unsigned/ad-hoc dengan
batas per platform yang didokumentasikan di `apps/native/README.md`;
signing resmi menunggu keputusan release pemilik.
