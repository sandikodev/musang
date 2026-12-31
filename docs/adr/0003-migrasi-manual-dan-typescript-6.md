# ADR 0003 — Migrasi SQL manual dan TypeScript 6

Status: diterima berdasarkan bukti spike Fase 1 (31 Desember 2026).

1. `drizzle-kit` tidak dipakai: versi terpasangnya menarik paket `tsx` dan
   `esbuild` transitif dengan postinstall Node. Migrasi SQL ditulis manual di
   `apps/server/drizzle/*.sql`, direview, dan diterapkan `apps/server/scripts/migrate.ts` (Bun).
   Skema Drizzle di `apps/server/src/lib/server/schema.ts` adalah cermin SQL tersebut.
2. TypeScript dipin 6.0.3, bukan 7.1.2: `svelte-kit sync` dengan TypeScript 7
   gagal di Bun (`stdout._handle.fd` pada sync channel TS7). SvelteKit 3
   mensyaratkan minimum TypeScript 6, jadi 6.0.3 memenuhi syarat.
3. Lefthook tidak dipasang lewat registry paket (postinstall-nya memanggil
   Node dan diblokir Bun); `lefthook.yml` tetap ada untuk dipasang via mise.
