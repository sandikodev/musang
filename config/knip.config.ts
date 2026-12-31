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
			entry: [
				'scripts/*.ts',
				'src/**/*.test.ts',
				'src/service-worker/index.ts',
				'src/hooks.server.ts'
			],
			project: ['src/**/*.ts', 'src/**/*.svelte', 'scripts/*.ts'],
			// tailwindcss dipakai lewat plugin Vite (Knip tidak melihatnya).
			ignoreDependencies: ['tailwindcss'],
			// Tabel Better Auth dipakai lewat namespace schema oleh drizzle adapter.
			ignoreIssues: { 'src/lib/server/schema.ts': ['exports'] }
		},
		'apps/cli': {
			entry: ['src/**/*.test.ts'],
			project: ['src/**/*.ts']
		},
		'apps/mcp': {
			entry: ['src/**/*.test.ts'],
			project: ['src/**/*.ts']
		},
		'apps/gateway': {
			entry: ['src/**/*.test.ts'],
			project: ['src/**/*.ts']
		},
		'apps/native': {
			entry: ['shell/*.js', 'shell/*.test.ts'],
			project: ['shell/*.js', 'shell/*.test.ts']
		},
		'packages/core': {
			entry: ['src/index.ts', 'src/**/*.test.ts'],
			project: ['src/**/*.ts']
		},
		'packages/brand': {
			entry: ['scripts/*.ts'],
			project: ['scripts/*.ts']
		}
	},
	ignoreExportsUsedInFile: true
};

export default config;
