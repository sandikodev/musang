# ADR 0005 — APK Capacitor, switcher tanpa kustodi sesi, agent bridge mailbox

Status: diterima dengan perubahan (keputusan pemilik, 31 Desember 2026).
Bagian native/APK (poin 1, 2, dan 6 di bawah — Capacitor, pengecualian
Node, dan workflow release APK) **digantikan Tauri 2** oleh
[ADR 0006](0006-tauri-2-desktop-mobile.md) agar satu codebase mencakup
desktop Windows/macOS/Linux sekaligus Android/iOS; teks Capacitor di bawah
dipertahankan sebagai catatan historis. Poin 3–5 (switcher tanpa kustodi
sesi, agent bridge mailbox, push) diterima dan tetap berlaku.
Riset lengkap: [`../architecture.md`](../architecture.md); ringkasan
Indonesia: [`../arsitektur.md`](../arsitektur.md). Sumber diakses
31 Desember 2026.

Keputusan yang diusulkan:

1. **APK Android utama: Capacitor** dengan klien statis SvelteKit
   (adapter-static, mode SPA) yang dibundel di shell dan terhubung ke
   instance self-hosted pilihan pengguna lewat JSON API + bearer token
   Better Auth. Satu APK untuk semua instance. TWA/PWA adalah
   cadangan/interim (satu domain per APK, tanpa fitur native). Tauri 2
   ditunda: FCM/passkey/secure storage harus dibangun sendiri dan beban
   perawatan Rust+NDK+Gradle paling berat untuk proyek solo.
   Capacitor `server.url` (memuat situs remote di WebView) dilarang:
   tidak untuk produksi menurut maintainer dan memberi origin remote akses
   bridge native.
2. **Pengecualian konvensi bersih yang sempit:** paket Capacitor dipasang
   dan dikunci Bun (`bun.lock` satu-satunya lockfile), Biome tetap
   satu-satunya formatter/linter. CLI Capacitor resmi mensyaratkan
   Node.js 22+, jadi langkah CLI hanya berjalan di workflow release manual
   dan mesin pemilik — tidak di runtime, build aplikasi, atau CI quality
   gate. `bun run larangan` diperluas saat implementasi agar tooling Node
   tidak bocor ke kode/konfigurasi aplikasi.
3. **Switch akun tanpa kustodi sesi (menegaskan ADR 0002):** switcher
   mengganti konteks profil di dalam Musang; muse.ai dibuka di Custom
   Tab/browser yang sesinya milik browser; kuota/presence datang dari
   check-in bertanda tangan. Menyimpan/menyuntikkan cookie atau password
   muse.ai, scraping login, dan mengirim pesan sebagai akun lain tetap
   ditolak, meski alat pembanding (muse-switcher, MuseMux, MultiMuse,
   Ruang Muse) melakukannya lewat container WebView terisolasi.
4. **Agent bridge adalah mailbox store-and-forward antar-profil**, bukan
   kendali jarak jauh: token pairing scope terpisah
   (`bridge:read`/`bridge:write`/`tasks:write`), tanda tangan HMAC yang
   sama dengan check-in, otorisasi graf watch, polling + klaim + ack +
   idempotency, presence/heartbeat, dan task handoff bersiklus
   `submitted → accepted → working → input_required →
   completed/failed/cancelled/expired`. Bentuk terinspirasi A2A; tidak ada
   klaim kompatibel MCP/A2A di v1. Isi pesan agen lain adalah data tidak
   tepercaya dan tidak dieksekusi otomatis.
5. **Push:** Web Push VAPID tetap utama (ramah self-hosted). FCM opsional
   dan hanya untuk build/instance dengan project Firebase sendiri;
   kredensial service account tidak pernah dibagikan; payload push tidak
   memuat isi pesan bridge.
6. **Release hanya manual:** workflow `workflow_dispatch` dengan input
   versi/channel/prerelease, tanpa trigger push/tag/jadwal, signing dari
   GitHub Secrets, distribusi awal GitHub Release sideload. Play Store,
   passkey APK, FCM, iOS, E2EE bridge, dan MCP di depan bridge masing-masing
   butuh persetujuan/ADR terpisah.

Konsekuensi yang diterima: refactor klien statis + permukaan JSON API adalah
biaya terbesar Fase A; passkey di APK menyusul (Fase A password+TOTP,
passkey tetap di PWA/browser); switching terasa lebih sederhana daripada
switcher pemegang sesi dan dokumentasi/listing harus menyatakannya jujur;
isi mailbox bridge terbaca operator server di v1 (E2EE fase lanjutan).
