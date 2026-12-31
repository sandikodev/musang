---

title: "Native builds (Tauri)"
keywords: "tauri windows macos linux appimage android ios signing unsigned notarized trial build"
excerpt: "Build native Tauri enam platform dan batas signing tiap platform, apa adanya."
order: 2
---

Aplikasi native memakai Tauri 2 dengan identifier `dev.sandiko.musang`. Shell native adalah pemilih instance: masukkan URL instance Musang milikmu sekali, aplikasi memeriksa `/healthz`, lalu WebView membuka instance tersebut tanpa memberi bridge native ke origin instance.

| Platform | Bentuk trial build           | Catatan jujur                                 |
| -------- | ---------------------------- | --------------------------------------------- |
| Windows  | NSIS + MSI                   | Unsigned, SmartScreen bisa memperingatkan     |
| macOS    | App + DMG universal          | Ad-hoc signed, belum notarized                |
| Linux    | AppImage + deb + rpm         | Arch, Debian, Ubuntu, dan distro lain         |
| Android  | APK debug + APK/AAB unsigned | Debug bisa sideload, release belum untuk Play |
| iOS      | Simulator + device unsigned  | iPhone fisik butuh Apple Developer Program    |

Trial build dijalankan manual dari tab Actions dan artefaknya untuk pengujian serta kontribusi. Release resmi hanya diterbitkan atas permintaan eksplisit maintainer, bukan otomatis setiap commit. Prasyarat build sendiri — Bun, Rust, dependensi WebKitGTK di Linux, Xcode, Android SDK/NDK/JDK 17 — didokumentasikan di `apps/native/README.md` di repo.
