#!/usr/bin/env bun
import { mcpHttpConfigFromEnv, serveMcpHttp } from './http';
import { handleLine } from './server';

const options = {
	url: process.env.MUSANG_URL ?? 'http://127.0.0.1:3000',
	token: process.env.MUSANG_TOKEN,
	bridgeToken: process.env.MUSANG_BRIDGE_TOKEN
};

// Transport: stdio (bawaan) atau Streamable HTTP loopback.
//   musang-mcp                  stdio
//   musang-mcp serve            stdio
//   musang-mcp serve http       POST /mcp di 127.0.0.1 (MUSANG_MCP_HTTP_*)
//   MUSANG_MCP_TRANSPORT=http   sama dengan serve http
const args = process.argv.slice(2).filter((arg) => arg !== 'serve');
const wantHttp =
	args.includes('http') || args.includes('--http') || process.env.MUSANG_MCP_TRANSPORT === 'http';
const unknown = args.filter((arg) => arg !== 'http' && arg !== '--http' && arg !== 'stdio');
if (unknown.length > 0) {
	console.error(
		`Penggunaan: musang-mcp [serve] [stdio|http]. Argumen tidak dikenal: ${unknown.join(' ')}`
	);
	process.exit(2);
}

if (wantHttp) {
	try {
		const config = mcpHttpConfigFromEnv(process.env);
		const server = serveMcpHttp(options, config);
		console.error(
			`Musang MCP HTTP mendengarkan http://${config.host}:${server.port}/mcp ` +
				`(loopback saja, token klien ${config.token ? 'terisi' : 'BELUM diisi: endpoint menjawab 503'}).`
		);
	} catch (error) {
		console.error(error instanceof Error ? error.message : 'MCP HTTP gagal start.');
		process.exit(1);
	}
} else {
	// stdio: satu pesan JSON-RPC per baris. stdout khusus protokol;
	// diagnostik apa pun ke stderr.
	const decoder = new TextDecoder();
	let buffer = '';
	for await (const chunk of Bun.stdin.stream()) {
		buffer += decoder.decode(chunk, { stream: true });
		let newline = buffer.indexOf('\n');
		while (newline >= 0) {
			const line = buffer.slice(0, newline).trim();
			buffer = buffer.slice(newline + 1);
			if (line) {
				const response = await handleLine(line, options);
				if (response) process.stdout.write(`${response}\n`);
			}
			newline = buffer.indexOf('\n');
		}
	}
}
