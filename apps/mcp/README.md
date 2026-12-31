# @musang/mcp — MCP server stdio read-only

MCP server Musang (ADR 0008) untuk agent/harness mana pun: transport
stdio, satu pesan JSON-RPC per baris, tanpa port dan tanpa dependensi
baru. Tools read-only: `musang_status`, `accounts_list`,
`best_account`, `reset_times`. Tidak ada tool tulis; handoff bridge
menyusul tahap berikutnya.

Server berbicara ke daemon Musang lewat HTTP dengan token permukaan
(`MUSANG_TOKEN`, sama dengan `MUSANG_SURFACE_TOKEN` di server) dan
tidak membuka database.

## Jalankan

```sh
export MUSANG_URL=https://musang.contoh.id
export MUSANG_TOKEN=<token-permukaan-yang-sama>
bun apps/mcp/src/main.ts
```

Dari root repo: `bun run mcp:serve`.

## Konfigurasi harness generik

Bentuk umum konfigurasi MCP stdio di harness (Claude Code, Codex,
OpenCode, Cursor, dan sejenisnya menyesuaikan nama field-nya):

```json
{
	"mcpServers": {
		"musang": {
			"command": "bun",
			"args": ["/path/ke/musang/apps/mcp/src/main.ts"],
			"env": {
				"MUSANG_URL": "https://musang.contoh.id",
				"MUSANG_TOKEN": "<token-permukaan>"
			}
		}
	}
}
```

Hasil tool diberi label data read-only, bukan instruksi. Deskripsi
tool statis; mengubahnya adalah perubahan permukaan kepercayaan.
