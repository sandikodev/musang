# Musang Gateway — LLM gateway lokal PAYG

Data-plane terpisah Musang Online (ADR 0008 tahap 3): satu endpoint lokal
agar harness milik pengguna sendiri (Claude Code, Codex, OpenCode, Cline,
SDK OpenAI/Anthropic) mengonsumsi model Meta lewat **Meta Model API key
pay-as-you-go milik pengguna sendiri**. Bukan pooling langganan: tidak ada
kredensial muse.ai/Muse Code, cookie sesi, rotasi akun, atau sidecar
pihak ketiga di sini.

> Peringatan ketentuan: gateway ini untuk pemakaian sendiri di mesin
> sendiri dengan key sendiri. Jangan operasikan sebagai layanan publik
> atau untuk pihak ketiga; ketentuan Meta melarang menyediakan akses
> model/key ke pihak ketiga lewat aggregator/gateway/proxy tanpa izin
> tertulis. Ini bukan nasihat hukum.

## Menjalankan

```sh
export MUSANG_MODEL_API_KEY=...        # Meta Model API key PAYG milik sendiri
export MUSANG_GATEWAY_TOKEN=...        # token lokal acak kuat untuk harness
bun run gateway:serve                  # dari root repo
# atau dikelola CLI (pidfile + log di data dir pengguna):
musang gateway start
musang gateway status
musang gateway logs
musang gateway stop
```

Default bind `127.0.0.1:8787`. Bind non-loopback ditolak kecuali
`MUSANG_GATEWAY_ALLOW_PUBLIC=1` eksplisit, dengan peringatan saat start.
Tanpa `MUSANG_GATEWAY_TOKEN` atau tanpa `MUSANG_MODEL_API_KEY` gateway
menolak melayani (503), tidak pernah terbuka tanpa auth.

Dari repo tanpa memasang binary, arahkan CLI ke entrypoint-nya:

```sh
export MUSANG_GATEWAY_CMD="bun /path/ke/repo/apps/gateway/src/main.ts"
musang gateway start
```

Untuk produksi jangka panjang, systemd/Docker yang menjalankan
`bun apps/gateway/src/main.ts` dengan env yang sama juga sah; pidfile CLI
untuk proses lokal/Termux.

## Endpoint

| Endpoint                    | Keterangan                                                              |
| --------------------------- | ----------------------------------------------------------------------- |
| `POST /v1/chat/completions` | Diteruskan apa adanya ke Meta Model API format sama, streaming termasuk |
| `POST /v1/messages`         | Format Anthropic-compatible, diteruskan apa adanya                      |
| `GET /v1/models`            | Katalog model upstream                                                  |
| `GET /musang/status`        | Status + ringkasan usage lokal (token lokal wajib)                      |
| `GET /healthz`              | Hidup + apakah key terisi (tanpa nilai key)                             |

Harness menunjuk base URL `http://127.0.0.1:8787/v1` (OpenAI-compatible)
atau `http://127.0.0.1:8787` (Anthropic-compatible) dengan token lokal
`MUSANG_GATEWAY_TOKEN` sebagai bearer/`x-api-key` harness. Cookie dan
authorization klien tidak diteruskan ke upstream; upstream selalu memakai
key server. Body dibatasi (`MUSANG_GATEWAY_MAX_BODY_BYTES`, default 4 MiB),
upstream timeout `MUSANG_GATEWAY_TIMEOUT_MS` (default 180 detik).

Log terstruktur per permintaan hanya berisi waktu, path, model, status,
latensi, dan token usage bila upstream mengembalikannya. Isi prompt,
respons, key, dan token tidak pernah dicatat atau disimpan.

## Lingkungan

| Variabel                      | Default                 | Keterangan                                    |
| ----------------------------- | ----------------------- | --------------------------------------------- |
| `MUSANG_MODEL_API_KEY`        | kosong                  | Meta Model API key PAYG sendiri; kosong = 503 |
| `MUSANG_GATEWAY_TOKEN`        | kosong                  | Token lokal harness; kosong = 503             |
| `MUSANG_GATEWAY_HOST`         | `127.0.0.1`             | Loopback saja kecuali opt-in publik           |
| `MUSANG_GATEWAY_PORT`         | `8787`                  | Port listen                                   |
| `MUSANG_GATEWAY_ALLOW_PUBLIC` | kosong                  | `1` mengizinkan bind non-loopback             |
| `MUSANG_DATA_DIR`             | `~/.local/share/musang` | Pidfile + log untuk CLI                       |
| `MUSANG_GATEWAY_CMD`          | `musang-gateway`        | Perintah yang dijalankan CLI saat start       |

## Smoke test stub

`bun run gateway:smoke` menjalankan gateway nyata di loopback melawan
upstream stub lokal (models, chat completions, messages, streaming,
dan ringkasan usage) tanpa key asli dan tanpa jaringan keluar. Stub
yang sama dipakai test biasa (`bun test apps/gateway/src`).
