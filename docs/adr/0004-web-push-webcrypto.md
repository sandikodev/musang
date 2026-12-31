# ADR 0004 — Web Push dengan WebCrypto, tanpa library Node

Status: diterima (Fase 4, 31 Desember 2026).

Keputusan: pengiriman Web Push diimplementasikan sendiri di
`apps/server/src/lib/server/push/web-push.ts` memakai WebCrypto Bun: VAPID ES256
(RFC 8292) dan enkripsi payload aes128gcm (RFC 8291/8188, HKDF + ECDH
P-256 + AES-GCM). Library `web-push` klasik tidak dipakai karena menarik
modul `https`/`crypto` Node. QR TOTP dirender lokal oleh `uqr` (ESM, tanpa
dependensi runtime). Ikon PWA PNG dibuat script Bun deterministik
(`packages/brand/scripts/buat-ikon.ts`), tanpa dependensi gambar.

Konsekuensi: kebenaran enkripsi dijaga test struktur header + verifikasi
JWT; pengiriman ke push service sungguhan dan ceremony passkey tetap harus
diuji di browser/perangkat nyata saat staging. Outbox per
penerima/subscription dengan dedupe-key + claim token mencegah kirim dobel;
subscription 404/410 dihapus.
