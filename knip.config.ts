import type { KnipConfig } from 'knip';

const config: KnipConfig = {
	entry: ['scripts/*.ts'],
	project: ['src/**/*.ts', 'src/**/*.svelte', 'scripts/*.ts'],
	ignoreDependencies: ['tailwindcss'],
	ignoreExportsUsedInFile: true,
	// Tabel Better Auth dipakai lewat namespace schema oleh drizzle adapter.
	ignoreIssues: { 'src/lib/server/schema.ts': ['exports'] }
};

export default config;
