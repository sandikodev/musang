# @musang/mcp — MCP server stdio

MCP server Musang (ADR 0008) untuk agent/harness mana pun: transport
stdio, satu pesan JSON-RPC per baris, tanpa port dan tanpa dependensi
baru. Tools status read-only: `musang_status`, `accounts_list`,
`best_account`, `reset_times`. Tools bridge: `persona_list`,
`inbox_list`, `send_task`, `claim_task`, `complete_task`.

Server berbicara ke daemon Musang lewat HTTP dan tidak membuka
database. Tool status memakai token permukaan (`MUSANG_TOKEN`); tool
bridge memakai token bridge terpisah (`MUSANG_BRIDGE_TOKEN`, sama
dengan nilai di server). Tanpa token bridge, tool bridge ditolak daemon.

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
				"MUSANG_TOKEN": "<token-permukaan>",
				"MUSANG_BRIDGE_TOKEN": "<token-bridge>"
			}
		}
	}
}
```

Hasil tool diberi label data tak tepercaya, bukan instruksi. Isi
mailbox dari agen lain tidak pernah menaikkan capability penerima. Deskripsi
tool statis; mengubahnya adalah perubahan permukaan kepercayaan.
