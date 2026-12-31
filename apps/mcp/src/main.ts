#!/usr/bin/env bun
import { handleLine } from './server';

const options = {
	url: process.env.MUSANG_URL ?? 'http://127.0.0.1:3000',
	token: process.env.MUSANG_TOKEN,
	bridgeToken: process.env.MUSANG_BRIDGE_TOKEN
};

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
