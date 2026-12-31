# ADR 0008 — Arsitektur berlapis: satu core/daemon, banyak permukaan

Status: diterima (31 Desember 2026).

## Konteks

Musang Online tumbuh dari dashboard pemantau kuota menjadi calon fondasi
koordinasi banyak akun Muse: pemilik ingin GUI web/APK, CLI di
terminal/Termux, MCP server yang bisa dikonsumsi agent atau harness mana
pun, agent bridge antar-akun Muse yang masing-masing punya identitas dan
kepribadian, dan LLM gateway agar model bisa dikonsumsi harness lain.
Tanpa batas lapis yang tegas, tiap permukaan akan menumbuhkan logika
bisnisnya sendiri, tokennya sendiri, dan tafsir keamanannya sendiri.

Riset gateway + MCP (31 Desember 2026, laporan internal maintainer)
menyimpulkan tiga hal yang mengikat keputusan ini. Pertama, Meta Model API
adalah inference pay-as-you-go (PAYG) dengan format Responses, Chat
Completions, dan Messages; harness sudah bisa mengonsumsi model langsung
tanpa proxy. Kedua, ketentuan Meta melarang membagikan/menjual API key,
memakai kredensial langganan di luar coding harness Meta atau untuk
mengakali limit, dan menyediakan akses ke pihak ketiga lewat
aggregator/gateway/proxy tanpa izin tertulis; pooling kredensial
langganan muse.ai/Muse Code adalah pelanggaran langsung, bukan
celah. Ketiga, MCP adalah control-plane (status, rekomendasi, handoff),
bukan proxy model; keduanya lapis yang berbeda dan tidak boleh dicampur.

ADR ini memperluas [ADR 0005](0005-apk-switcher-agent-bridge.md) (switcher
tanpa kustodi sesi, bridge mailbox) dan menegaskan kembali
[ADR 0002](0002-pairing-tanpa-kredensial.md): kata sandi dan cookie sesi
muse.ai tidak pernah diterima, disimpan, atau dikirim.

## Keputusan

### 1. Satu core/daemon, domain tunggal

Satu core/daemon Musang adalah satu-satunya pemilik domain: identitas
akun/profil, kuota dan snapshot, persona registry, presence,
mailbox/tugas bridge, alert/outbox, dan audit log. Semua permukaan adalah
klien core ini; tidak ada logika bisnis duplikat per permukaan. Aturan
kuota, otorisasi graf saling-pantau, siklus tugas, dan dedupe alert hidup
sekali di domain, lalu dipakai GUI, CLI, MCP, dan bridge apa adanya.

Secara fisik core hari ini adalah server SvelteKit + Bun di `apps/server`
(domain murni di `src/lib/domain/`, use-case di `src/lib/server/`).
Sesuai [ADR 0007](0007-struktur-monorepo.md) belum ada `packages/core`:
ekstraksi paket dilakukan saat konsumen kedua yang nyata (CLI/MCP sebagai
proses terpisah) benar-benar berbagi logika, dan konsumen itulah yang
menentukan batas paketnya. "Core/daemon" di ADR ini adalah batas logis
yang mengikat sejak sekarang, bukan janji struktur folder.

### 2. Permukaan manusia: GUI web/APK dan CLI `musang`

- **GUI** web (PWA) dan APK/desktop Tauri adalah permukaan manusia utama.
  Shell native tetap pemilih instance yang membuka instance self-hosted
  pengguna; origin remote tidak mendapat bridge native
  ([ADR 0006](0006-tauri-2-desktop-mobile.md)).
- **CLI `musang`** adalah binary terpisah untuk terminal, Termux, desktop,
  dan server, dengan perintah setidaknya `musang start`, `stop`,
  `restart`, `status`, `logs`, `accounts`, `gateway status`, dan
  `mcp serve`. CLI berbicara ke daemon yang sama lewat HTTP loopback atau
  socket lokal, sehingga perintah CLI dan tombol GUI mengontrol proses
  yang sama dan membaca keadaan yang sama.
- APK tidak otomatis menyediakan perintah `musang` di Termux; keduanya
  artefak berbeda dari core yang sama. Daemon yang berjalan di Android
  tunduk pada foreground service dan kebijakan baterai, jadi daemon utama
  yang selalu menyala tetap di VPS/komputer; APK berperan sebagai remote
  control dan permukaan glanceable, bukan server utama.

### 3. MCP server sebagai control-plane

MCP server Musang adalah pintu kontrol untuk agent/harness mana pun
(Claude Code, Codex, OpenCode, Cursor, dan sejenisnya). Istilah "listen
MCP" diluruskan: transport stdio tidak membuka port, sedangkan
Streamable HTTP listen di satu endpoint. Urutan transport: **stdio dulu**
(subprocess, domain kepercayaan sama dengan harness), lalu **Streamable
HTTP loopback** dengan token per klien, dan **OAuth hanya bila remote**
benar-benar dibutuhkan.

Isi MCP adalah control-plane, bukan data-plane model:

- Tools: status kuota dan daftar akun, `best_account` sebagai
  **rekomendasi** (bukan rotasi otomatis pengakali kuota), presence,
  alert aktif, serta handoff tugas bridge (buat/klaim/selesai) dengan
  lease dan idempotency.
- Resources: status kuota per akun, riwayat check-in, alert aktif,
  kartu persona.
- Prompts: template digest kuota dan triase handoff antar-akun.

Deskripsi tool bersifat statis dan ter-review; perubahan deskripsi adalah
perubahan permukaan kepercayaan, bukan sekadar teks.

### 4. Agent bridge/mesh antar-akun Muse

Bridge menghubungkan akun-akun Muse yang masing-masing punya identitas
dan kepribadian sendiri, dan dikontrol lewat MCP di atas:

- **Persona registry** per akun: nama, peran, keahlian, soul/gaya,
  cakupan memori, kemampuan yang dideklarasikan, tingkat kepercayaan
  (trust), dan presence. Antar-akun saling mengenali lewat kartu
  identitas ini, bukan lewat sesi login satu sama lain.
- **Mailbox store-and-forward**: pesan dan tugas tersimpan di core,
  diambil penerima saat check-in/polling, dengan klaim lease, ack, dan
  idempotency; siklus tugas `submitted → accepted → working →
  completed/failed` (plus `input_required`/`cancelled`/`expired` sesuai
  ADR 0005). Otorisasi mengikuti graf saling-pantau; admin bisa
  mengaktifkan pesan se-instance secara eksplisit.
- **Bridge tidak membangunkan akun secara ajaib.** Tiap akun tetap perlu
  konektor yang check-in/polling mailbox, atau koneksi Muse Network bila
  tersedia. Pesan menunggu dengan aman sampai akun itu datang; presence
  basi ditampilkan basi, tidak pernah diklaim online.
- **Pesan agen lain adalah data tak tepercaya.** Isi mailbox tidak pernah
  dieksekusi otomatis, tidak menaikkan capability penerima, dan tindakan
  berkonsekuensi tetap butuh persetujuan manusia penerima. Ini batas
  anti prompt-injection antar-agen.

Pola ini terinspirasi proyek ekosistem seperti open-agent-bridge (hub
komunikasi lokal antar-harness lewat MCP dengan namespace identity) dan
opencode-mesh (mailbox bernama per agent, team pool, wake sesi idle).
Keduanya **referensi pola, bukan dependensi**: Musang tidak membundel,
memanggil, atau mengklaim kompatibilitas dengan keduanya, dan pola
anti-deteksi/spoofing dari ekosistem sejenis tidak ditiru.

### 5. LLM gateway terpisah sebagai data-plane model

LLM gateway adalah lapis terpisah yang khusus menyajikan model untuk
dikonsumsi harness lain (format OpenAI/Anthropic-compatible), bukan alat
koordinasi agent dan bukan bagian dari bridge/MCP. Gateway hanya memakai
**Meta Model API key PAYG milik sendiri** pengguna, dilayani loopback
untuk harness milik pengguna sendiri, dengan routing sadar kuota dari
watcher sebagai rekomendasi dan failover yang jujur.

Ditolak secara permanen sebagai data-plane: pooling/rotasi kredensial
langganan muse.ai atau Muse Code, cookie sesi, ekstraksi token
login, dan sidecar pihak ketiga yang melakukan hal itu atas nama Musang.
Alasannya ketentuan Meta di atas plus kustodi kredensial banyak akun;
keputusan ini hanya bisa diubah keputusan pemilik eksplisit yang mengubah
identitas proyek, bukan oleh fitur.

### 6. Batas keamanan antar-lapis

- Token scope terpisah per permukaan dan per akun: token check-in tidak
  bisa membaca mailbox, token MCP read-only tidak bisa membuat tugas,
  token bridge satu akun tidak bisa bertindak sebagai akun lain. Token
  baru tidak mewarisi kuasa token lama secara diam-diam.
- Autentikasi agent memakai skema yang sama dengan check-in: secret hanya
  tersimpan sebagai hash, tanda tangan HMAC, jendela timestamp, nonce
  anti-replay, dan idempotency key. Sesi manusia (cookie/passkey/TOTP)
  dan token agent tidak saling menggantikan.
- Capability tidak naik lewat pesan: isi mailbox, hasil tugas, dan
  deskripsi persona tidak pernah memberi izin baru kepada penerima atau
  pengirim.
- Setiap tindakan lintas lapis (kirim tugas, klaim, transisi, perubahan
  persona, pemakaian gateway) tercatat di audit log core.
- Secret gateway (Model API key) tinggal di `.env` server mode 600 milik
  pengguna, tidak pernah masuk repo, log, atau payload MCP/bridge.

### 7. Urutan implementasi

1. **MCP read-only + CLI `musang`** — status kuota, best_account, presence,
   alert; CLI start/stop/restart/status/logs/accounts. Aman, langsung
   berguna, tidak menyentuh kredensial.
2. **Mailbox bridge** — persona registry, handoff dengan lease/ack/
   idempotency, dikontrol lewat MCP.
3. **Gateway PAYG** — Model API key sendiri, loopback, format
   OpenAI/Anthropic-compatible.
4. **Adapter provider** — provider PAYG lain di belakang gateway yang
   sama, pola deployment/model-group ala gateway PAYG yang sah.

Tiap tahap adalah perubahan tersendiri dengan test dan review; ADR ini
mengunci batas lapisnya, bukan mengesahkan implementasi semuanya sekaligus.

## Konsekuensi

Yang didapat: satu sumber kebenaran domain untuk semua permukaan;
harness/agent mana pun bisa mengorkestrasi armada akun lewat MCP tanpa
Musang memegang kredensial siapa pun; CLI dan GUI tidak pernah berbeda
pendapat soal keadaan daemon; gateway model tetap mungkin tanpa melanggar
ketentuan langganan.

Harga yang dibayar: permukaan bertambah (CLI, MCP, gateway) berarti
permukaan token, test, dan dokumentasi bertambah; bridge tetap
store-and-forward sehingga terasa kurang "hidup" dibanding alat pemegang
sesi; gateway PAYG berarti pengguna membayar per token di luar langganan
muse.ai-nya, dan ketersediaan Model API/billing per negara harus
diverifikasi pengguna sebelum mengandalkan tahap 3.

## Alternatif yang ditolak

- **Pooling kredensial langganan / cookie sesi sebagai gateway** (pola
  sebagian alat pembanding dan sidecar seperti CLIProxyAPI mode login
  langganan): pelanggaran ketentuan Meta, kustodi kredensial banyak akun,
  rapuh terhadap perubahan UI/sesi. Ditolak, bukan ditunda.
- **Logika per permukaan** (CLI/MCP/APK masing-masing menghitung kuota
  dan otorisasi sendiri): cepat di awal, lalu berbeda pendapat soal
  keadaan dan keamanan. Ditolak demi core tunggal.
- **MCP sebagai proxy model**: mencampur control-plane dan data-plane,
  mengaburkan batas token dan audit. Ditolak; gateway adalah lapis
  sendiri.
- **Daemon utama di APK Android**: foreground service dan baterai membuat
  keandalan daemon ponsel tidak layak jadi fondasi. APK adalah remote
  control; daemon utama di VPS/komputer selalu menyala.
- **Mengambil open-agent-bridge/opencode-mesh sebagai dependensi**:
  kebutuhan Musang (akun Muse berpersona, store-and-forward, tanpa
  kustodi sesi) berbeda dari sesi coding lokal; pola dipinjam, kode dan
  dependensi tidak.
