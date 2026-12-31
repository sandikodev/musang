import type { KnipConfig } from 'knip';

// Monorepo Bun workspaces: Knip memetakan entry/project per workspace.
// Workspace root ('.') menampung tools/ + deploy/ yang bukan paket sendiri.
const config: KnipConfig = {
	workspaces: {
		'.': {
			entry: ['tools/**/*.ts', 'deploy/*.test.ts'],
			project: ['tools/**/*.ts', 'deploy/*.test.ts']
		},
		'apps/server': {
			entry: ['scripts/*.ts', 'src/**/*.test.ts'],
			project: ['src/**/*.ts', 'src/**/*.svelte', 'scripts/*.ts'],
			// tailwindcss dipakai lewat plugin Vite; @musang/brand hanya lewat
			// @import CSS di app.css (Knip tidak mengikuti impor CSS).
			ignoreDependencies: ['tailwindcss', '@musang/brand'],
			// Tabel Better Auth dipakai lewat namespace schema oleh drizzle adapter.
			ignoreIssues: { 'src/lib/server/schema.ts': ['exports'] }
		},
		'apps/native': {
			entry: ['shell/*.js', 'shell/*.test.ts'],
			project: ['shell/*.js', 'shell/*.test.ts']
		},
		'packages/brand': {
			entry: ['scripts/*.ts'],
			project: ['scripts/*.ts']
		}
	},
	ignoreExportsUsedInFile: true
};

export default config;
