---

title: "Keamanan & privasi"
keywords: "passkey totp undangan invite-only secret https backup security disclosure password cookie"
excerpt: "Keamanan dan privasi: invite-only, passkey/TOTP, tanpa password atau cookie Muse."
order: 4
---

Musang Online dirancang self-hosted agar data kuota dan kredensial aplikasimu tidak perlu dipercayakan ke server pihak ketiga. Registrasi hanya lewat undangan, admin pertama dibuat dengan setup token, dan passkey/TOTP tersedia di halaman Keamanan.

Jaga berkas `.env` di server dengan izin 600, jangan pernah commit secret, gunakan HTTPS, dan uji restore backup secara berkala. Secret dibuat dan dimasukkan langsung di server, tidak pernah dikirim lewat chat atau issue.

Menemukan celah keamanan? Laporkan secara bertanggung jawab lewat jalur di berkas `SECURITY.md` repo, jangan dibuka ke publik sebelum diperbaiki. Project ini tidak resmi dan tidak berafiliasi dengan Meta.
