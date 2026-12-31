# ADR 0001 — Stack Opsi A: SvelteKit 3 + Bun + Biome

Status: diterima (disetujui pemilik, 31 Desember 2026).

Keputusan: SvelteKit 3 + Svelte 5 runes + TypeScript strict, Bun satu-satunya
runtime/package manager/script/test runner, `@sveltejs/adapter-bun` resmi,
Biome satu-satunya formatter/linter/organize-imports, Tailwind CSS v4,
Valibot di semua boundary, Better Auth invite-only (passkey + TOTP),
Drizzle + `bun:sqlite` WAL, Litestream, Docker `oven/bun` + Caddy.

Konsekuensi yang diterima: dukungan `.svelte` di Biome masih eksperimental
(wajib `html.experimentalFullSupportEnabled`); kemurnian tanpa Node dibuktikan
lewat gate di PATH tanpa Node, bukan dijanjikan dari dokumentasi upstream.
