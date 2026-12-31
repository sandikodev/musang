/** Aturan arah dependensi: routes -> application -> @musang/core; core murni, ui tidak menyentuh server. */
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
			name: 'routes-tanpa-db-schema',
			severity: 'error',
			comment:
				'Routes tidak mengimpor db/schema langsung; query lewat application, database lewat application/runtime.',
			from: { path: '^apps/server/src/routes' },
			to: { path: '^apps/server/src/lib/server/(db|schema)\\.ts$' }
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
				'CLI/MCP adalah klien daemon lewat HTTP; dilarang mengimpor apps/server atau membuka DB.',
			from: { path: '^apps/(cli|mcp)' },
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
