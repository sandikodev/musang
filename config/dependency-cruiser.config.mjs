/** Aturan arah dependensi (ADR 0008): routes/scripts -> application -> @musang/core.
 * Adapter db/schema/env/migrate hanya disentuh lapisan application
 * (composition root application/runtime); pengecualian sempit: handler
 * auth Better Auth di routes (api/auth, login, setup, undangan, keamanan,
 * logout) memang memanggil adapter auth langsung sebagai transport. */
export default {
	forbidden: [
		{
			name: 'core-murni',
			severity: 'error',
			comment: '@musang/core tidak boleh mengimpor apps/ atau framework/storage apa pun.',
			from: { path: '^packages/core' },
			to: {
				path: '^(apps/|node_modules/(@sveltejs|better-auth|@better-auth|drizzle-orm|svelte)/)'
			}
		},
		{
			name: 'ui-tanpa-server',
			severity: 'error',
			comment: 'Komponen UI tidak boleh mengimpor kode server.',
			from: { path: '^apps/server/src/lib/ui' },
			to: { path: '^apps/server/src/lib/server' }
		},
		{
			name: 'routes-tanpa-adapter',
			severity: 'error',
			comment:
				'Routes tidak mengimpor db/schema/env/migrate langsung; use-case lewat application, adapter lewat application/runtime.',
			from: { path: '^apps/server/src/routes' },
			to: { path: '^apps/server/src/lib/server/(db|schema|env|migrate)\\.ts$' }
		},
		{
			name: 'scripts-tanpa-adapter',
			severity: 'error',
			comment:
				'Script operasional tipis: dilarang membuka db/schema/env/migrate sendiri; pakai use-case application atau application/runtime.',
			from: { path: '^apps/server/scripts' },
			to: { path: '^apps/server/src/lib/server/(db|schema|env|migrate)\\.ts$' }
		},
		{
			name: 'application-tanpa-routes-ui',
			severity: 'error',
			comment: 'Lapisan application tidak boleh bergantung pada routes atau UI.',
			from: { path: '^apps/server/src/lib/server/application' },
			to: { path: '^apps/server/src/(routes|lib/ui)' }
		},
		{
			name: 'permukaan-tanpa-server',
			severity: 'error',
			comment:
				'CLI/MCP/gateway adalah permukaan terpisah; dilarang mengimpor apps/server atau membuka DB.',
			from: { path: '^apps/(cli|mcp|gateway)' },
			to: { path: '^apps/server' }
		},
		{
			name: 'tanpa-sirkular',
			severity: 'error',
			comment: 'Dependensi sirkular dilarang.',
			from: {},
			to: { circular: true }
		}
	],
	options: {
		doNotFollow: { path: 'node_modules' },
		tsPreCompilationDeps: true,
		enhancedResolveOptions: {
			exportsFields: ['exports'],
			conditionNames: ['import', 'require', 'default', 'types']
		}
	}
};
