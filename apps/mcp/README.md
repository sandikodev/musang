# @musang/mcp — MCP server stdio + Streamable HTTP loopback

MCP server Musang (ADR 0008) untuk agent/harness mana pun: transport stdio (satu pesan JSON-RPC per baris, tanpa port) dan
Streamable HTTP loopback (`POST /mcp`, lihat bawah), tanpa dependensi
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

## Streamable HTTP (loopback)

Transport kedua, tools yang sama persis dengan stdio, satu endpoint
`POST /mcp` stateless (notifikasi JSON-RPC dijawab `202`, `GET /mcp`
dijawab `405`; `GET /healthz` hanya melaporkan hidup + token terisi
atau tidak, tanpa nilainya):

```sh
export MUSANG_URL=http://127.0.0.1:3000
export MUSANG_TOKEN=<token-permukaan>
export MUSANG_BRIDGE_TOKEN=<token-bridge>
export MUSANG_MCP_HTTP_TOKEN=<acak-kuat-minimal-32-karakter>
bun run mcp:serve:http          # atau: bun apps/mcp/src/main.ts serve http
curl -s http://127.0.0.1:8788/mcp \
  -H "authorization: Bearer $MUSANG_MCP_HTTP_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Bind hanya loopback (`127.0.0.1` bawaan, port `8788`): host
non-loopback ditolak tanpa opt-in, karena akses remote butuh OAuth
(ADR 0008), bukan token statis terekspos. `MUSANG_MCP_HTTP_TOKEN`
adalah token per klien transport ini, terpisah dari token
permukaan/bridge ke daemon; tanpa token itu endpoint menjawab `503`,
token salah `401`, body dibatasi
(`MUSANG_MCP_HTTP_MAX_BODY_BYTES`, bawaan 256 KiB), respons selalu
`no-store`, dan `Origin` non-loopback ditolak. Variabel:
`MUSANG_MCP_HTTP_HOST`, `MUSANG_MCP_HTTP_PORT`,
`MUSANG_MCP_HTTP_TOKEN`, `MUSANG_MCP_HTTP_MAX_BODY_BYTES`, atau
`MUSANG_MCP_TRANSPORT=http` sebagai pengganti argumen `serve http`.
