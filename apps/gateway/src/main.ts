#!/usr/bin/env bun
import { configFromEnv, serveGateway } from './gateway';

try {
	const config = configFromEnv(process.env);
	const server = serveGateway({ config });
	console.error(
		`Musang gateway mendengarkan http://${config.host}:${server.port} ` +
			`(upstream Meta Model API, key ${config.modelApiKey ? 'terisi' : 'BELUM diisi'}, ` +
			`token lokal ${config.gatewayToken ? 'terisi' : 'BELUM diisi'}).`
	);
} catch (error) {
	console.error(error instanceof Error ? error.message : 'Gateway gagal start.');
	process.exitCode = 1;
}
