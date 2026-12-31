---

title: "Arsitektur"
keywords: "sveltekit bun sqlite drizzle better auth passkey totp litestream agent bridge switch roadmap cloudflare vercel"
excerpt: "Arsitektur server, auth invite-only, pairing token hash, shell native, dan roadmap desain."
order: 3
---

- **Server:** SvelteKit 3 + Svelte 5 + TypeScript strict di `apps/server`, dijalankan Bun dengan adapter-bun, Tailwind CSS v4, validasi Valibot di semua boundary, dan Biome sebagai satu-satunya formatter/linter.
- **Auth dan data:** Better Auth invite-only dengan passkey dan TOTP, Drizzle di atas `bun:sqlite` mode WAL, backup Litestream opsional ke object storage S3/R2.
- **Pairing:** tiap profil akun Muse punya token check-in scope tunggal yang disimpan hanya sebagai hash, dengan HMAC, timestamp, nonce anti-replay, dan idempotency. Tidak ada password atau cookie muse.ai yang disimpan dalam bentuk apa pun.
- **Native:** Tauri 2 di `apps/native` sebagai shell pemilih instance untuk Windows, macOS, Linux, Android, dan iOS.
- **Brand:** maskot, logo, banner, dan token desain satu sumber di `packages/brand`; situs ini menyalin aset resminya karena branch-nya orphan.
- **Roadmap desain:** switch konteks profil yang lebih dalam dan agent bridge mailbox antar-profil. Keduanya masih desain di dokumen arsitektur repo, belum fitur yang bisa dipakai.
- **Deploy:** lokal Bun dan Docker self-hosted adalah jalur yang teruji. Cloudflare Workers dan Vercel masih profil migrasi terdokumentasi, belum diimplementasikan.
