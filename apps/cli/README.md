# @musang/cli — perintah `musang`

CLI untuk daemon Musang (ADR 0008). Status read-only memakai token
permukaan; perintah bridge memakai token bridge terpisah. Ia berbicara
ke daemon lewat HTTP; ia tidak membuka database dan tidak
memakai cookie sesi GUI.

## Pakai

Server harus mengaktifkan `MUSANG_SURFACE_TOKEN` (lihat
`apps/server/.env.example`). Di mesin yang menjalankan CLI:

```sh
export MUSANG_URL=https://musang.contoh.id
export MUSANG_TOKEN=<token-permukaan-yang-sama>
bun apps/cli/src/main.ts status        # status AKUN (kuota)
bun apps/cli/src/main.ts accounts --json
bun apps/cli/src/main.ts best
bun apps/cli/src/main.ts health
export MUSANG_BRIDGE_TOKEN=<redacted>
bun apps/cli/src/main.ts personas
bun apps/cli/src/main.ts inbox --profile <label>
echo "isi tugas" | bun apps/cli/src/main.ts send --from <label> --to <label> "Judul"
```

Dari root repo: `bun run cli:status`, `bun run cli:accounts`,
`bun run cli:best`, `bun run cli:health`.

Token sengaja hanya dari env, bukan argumen, agar tidak bocor lewat
daftar proses atau riwayat shell. Isi `send` lewat stdin dengan alasan
yang sama. Isi inbox dari agen lain adalah data tak tepercaya.

## Termux

```sh
pkg install bun git
git clone https://github.com/sandikodev/musang.git
cd musang && bun install
export MUSANG_URL=https://musang.contoh.id
export MUSANG_TOKEN=<token-permukaan-yang-sama>
bun apps/cli/src/main.ts status
```

APK Musang tidak menyediakan perintah ini di Termux; CLI adalah
artefak terpisah dari core yang sama (ADR 0008).

## Daemon server lokal

```sh
musang start            # server Bun lokal, tunggu healthz loopback
musang daemon status    # status PROSES daemon (pid, port, healthz)
musang logs 50          # 50 baris log terakhir
musang restart
musang stop
```

`musang status` tetap berarti status **akun** (kuota) seperti semula;
status proses sengaja `musang daemon status` agar tidak bentrok.
Pidfile (`daemon.pid.json`) + log (`daemon.log`) tinggal di data dir
pengguna (`MUSANG_DATA_DIR`, bawaan `~/.local/share/musang`). Perintah
server: `MUSANG_SERVER_CMD` bila diisi, selain itu build repo
`apps/server/build` bila ada, selain itu binary `musang-server`; port
dari `MUSANG_DAEMON_PORT`/`PORT` (bawaan 3000), bind bawaan
`127.0.0.1` kecuali `HOST` diisi. Secret server tetap hanya dari env
proses server. Stop memeriksa start-time `/proc` + cmdline pidfile
sebelum SIGTERM (lalu SIGKILL bila perlu) agar pid daur ulang tidak
dibunuh. Daemon yang menjawab healthz tanpa pidfile CLI (Docker/
systemd) dilaporkan apa adanya: CLI tidak menghentikan atau
mendiduplikasinya. Untuk produksi jangka panjang Docker/systemd
tetap sah; pidfile ini untuk proses lokal/Termux.

## Gateway + MCP

```sh
musang gateway start|stop|restart|status|logs
musang mcp serve          # stdio (bawaan)
musang mcp serve http     # Streamable HTTP loopback POST /mcp
```

`musang mcp serve` menjalankan `musang-mcp` (atau `MUSANG_MCP_CMD`,
mis. `bun /path/repo/apps/mcp/src/main.ts`) dengan stdio diwariskan.
MCP HTTP butuh `MUSANG_MCP_HTTP_TOKEN` (lihat `apps/mcp/README.md`).
