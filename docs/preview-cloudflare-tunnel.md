# Preview lewat Cloudflare Tunnel

Cara tercepat mencoba aplikasi dari HP/perangkat lain sebelum ada VPS:
jalankan aplikasi di komputer Anda sendiri, lalu Cloudflare Tunnel memberi
URL HTTPS publik sementara. Tidak perlu membuka port router dan tidak perlu
domain untuk Quick Tunnel.

> Preview saja, bukan produksi. URL Quick Tunnel berubah setiap restart,
> tidak ada backup, dan siapa pun yang punya URL bisa membuka halaman
> login. Untuk pemakaian sungguhan pakai panduan `docs/deploy-vps.md`.

## Prasyarat

1. Bun 1.4.4 terpasang.
2. `cloudflared` terpasang:
   - macOS: `brew install cloudflared`
   - Windows: `winget install --id Cloudflare.cloudflared`
   - Linux: unduh paket resmi dari
     <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/>
3. Dependensi terpasang sekali: `bun install --frozen-lockfile`

## Satu perintah (Quick Tunnel)

Dari folder repo:

```sh
bun run preview:tunnel
```

Bila punya file ekspor 24 akun, impor sekalian (aman dijalankan berulang,
tidak membuat duplikat):

```sh
bun run preview:tunnel -- --ekspor <path>/ekspor-space-v1.json
```

Script akan:

1. Membuat `.env.preview` (izin 600) dengan secret acak + kunci VAPID,
   terpisah dari `.env` dev/produksi.
2. Menyiapkan database terpisah `data/preview.db`, menjalankan migrasi,
   dan mengimpor ekspor bila diberikan/ditemukan. Tanpa ekspor, database
   mulai kosong; akun bisa ditambah dari `/admin` dengan menempel daftar
   email.
3. Membangun aplikasi dan menjalankannya di `127.0.0.1:4173`
   (ganti dengan `--port <angka>` bila bentrok).
4. Membuka Quick Tunnel, lalu menyamakan `BETTER_AUTH_URL` persis dengan
   URL `https://….trycloudflare.com` yang diberikan dan me-restart
   aplikasi agar login, cookie, dan passkey benar.
5. Mencetak URL preview. Tekan `Ctrl+C` untuk menghentikan tunnel dan
   aplikasi sekaligus.

## Membuat admin pertama

Buka `<URL preview>/setup`, isi nama, email, kata sandi, dan token setup.
Token setup ada di file `.env.preview` pada baris `SETUP_TOKEN`. Script
sengaja tidak mencetaknya secara bawaan agar tidak tertinggal di log
terminal; bila ingin ditampilkan sekali di terminal Anda sendiri, jalankan:

```sh
bun run preview:tunnel -- --tampilkan-token-setup
```

Jangan bagikan token itu. Setelah admin pertama dibuat, halaman `/setup`
tertutup dan pengguna berikutnya hanya bisa masuk lewat undangan dari
`/admin`. Pada restart berikutnya script langsung mengarahkan ke `/login`.

Catatan passkey: passkey terikat ke hostname URL preview. Karena URL Quick
Tunnel berubah tiap restart, passkey yang didaftarkan di satu URL tidak
berlaku di URL berikutnya. Untuk passkey yang awet, pakai tunnel bernama
dengan domain sendiri (di bawah) atau deployment VPS.

## Tunnel bernama dengan domain sendiri

Bila domain Anda sudah di Cloudflare, buat tunnel di dashboard Cloudflare
(Zero Trust → Networks → Tunnels), arahkan public hostname
(mis. `pantau.contoh.id`) ke `http://127.0.0.1:4173`, lalu jalankan dengan
token tunnel lewat environment — token tidak disimpan ke repo dan tidak
dicetak:

```sh
CLOUDFLARED_TUNNEL_TOKEN=<token-dari-dashboard> \
  bun run preview:tunnel -- --hostname pantau.contoh.id
```

Di Windows PowerShell:

```powershell
$env:CLOUDFLARED_TUNNEL_TOKEN = "<token-dari-dashboard>"
bun run preview:tunnel -- --hostname pantau.contoh.id
```

Alternatif bila tunnel lokal sudah dikonfigurasi dengan
`cloudflared tunnel create` + file konfigurasi ingress ke
`http://127.0.0.1:4173`:

```sh
bun run preview:tunnel -- --hostname pantau.contoh.id --tunnel-name pantau
```

Dengan hostname tetap, `BETTER_AUTH_URL` menjadi `https://pantau.contoh.id`
sejak awal, jadi URL tidak berubah dan passkey tetap berlaku.

## Tanpa tunnel (lokal saja)

```sh
bun run preview:tunnel -- --tanpa-tunnel
```

Aplikasi jalan di `http://127.0.0.1:4173` dengan database preview yang sama.
Berguna untuk memeriksa aplikasi sebelum membuka tunnel.

## Troubleshooting

- **`cloudflared belum terpasang`** — pasang sesuai prasyarat di atas, lalu
  jalankan lagi.
- **Tunnel gagal dibuka** — biasanya jaringan, proxy, atau VPN memblokir
  koneksi keluar cloudflared. Coba jaringan lain (mis. tethering HP),
  matikan proxy/VPN, atau pakai tunnel bernama. Aplikasi lokal tetap bisa
  dibuka dengan `--tanpa-tunnel`.
- **Port bentrok** — pakai `--port 4174` (dan sesuaikan target ingress
  tunnel bernama ke port yang sama).
- **Login selalu kembali ke halaman login** — pastikan membuka URL persis
  yang dicetak script, bukan URL lama dari restart sebelumnya.
- **Mulai dari nol** — berhenti dengan `Ctrl+C`, hapus `data/preview.db*`
  dan `.env.preview`, lalu jalankan lagi. Ini hanya menghapus data preview,
  bukan data dev/produksi.
