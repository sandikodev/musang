# ADR 0002 — Pairing check-in tanpa kredensial muse.ai

Status: diterima.

Password/cookie akun muse.ai tidak disimpan dalam bentuk apa pun.
Tiap profil punya token pairing scope tunggal `checkin:write`; secret
diturunkan dari `PAIRING_MASTER_SECRET` + id token (HMAC), database hanya
menyimpan hash SHA-256 secret. Check-in ditandatangani HMAC dengan timestamp,
nonce anti-replay, dan idempotency-key; payload berversi divalidasi Valibot.
Token bisa dicabut per profil; rotasi master secret berarti rotasi semua token.
