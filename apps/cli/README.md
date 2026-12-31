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
bun apps/cli/src/main.ts status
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

## Batas jujur

`start`, `stop`, `restart`, `logs`, dan `gateway` belum tersedia di
CLI ini dan menjawab begitu dengan exit code 2. Daemon
dikelola Docker/systemd. MCP server ada di `apps/mcp`.
