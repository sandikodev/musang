# Kontribusi

- Satu alat untuk tiap pekerjaan: Bun (runtime/PM/test), Biome (format/lint/import).
- Dilarang: Node.js, npm, npx, yarn, pnpm, TSX/JSX, React, ESLint, Prettier,
  CommonJS, barrel file, `any`, cast untuk data eksternal, enum/namespace TS,
  lockfile selain `bun.lock`, secret di client, password/cookie akun terpantau.
- Dependensi langsung dipin persis (`exact = true` di bunfig.toml).
- Migrasi database: SQL baru di `drizzle/NNNN_nama.sql`, backward-compatible
  satu langkah, tidak pernah mengubah migrasi yang sudah terpasang.
- Commit Conventional Commits; PR squash; `bun run verify` harus hijau.
- Keputusan besar ditulis sebagai ADR di `docs/adr/`.
