/** Aturan arah dependensi: routes -> application -> domain; ui tidak menyentuh server. */
export default {
	forbidden: [
		{
			name: 'domain-murni',
			severity: 'error',
			comment: 'Domain tidak boleh mengimpor server, routes, atau UI.',
			from: { path: '^apps/server/src/lib/domain' },
			to: { path: '^apps/server/src/(lib/server|lib/ui|routes)' }
		},
		{
			name: 'ui-tanpa-server',
			severity: 'error',
			comment: 'Komponen UI tidak boleh mengimpor kode server.',
			from: { path: '^apps/server/src/lib/ui' },
			to: { path: '^apps/server/src/lib/server' }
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
