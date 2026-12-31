import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Penegak konvensi bersih: tidak ada alat/ekstensi terlarang di kode & konfigurasi.
// Penyebutan larangan di dokumentasi (*.md, README, CONTRIBUTING) dikecualikan.
const ROOTS = [
	'apps',
	'packages',
	'tools',
	'deploy',
	'config',
	'package.json',
	'biome.json',
	'bunfig.toml',
	'.config',
	'.github/workflows'
];
const PATTERNS: { label: string; regex: RegExp }[] = [
	{ label: 'npm/npx/yarn/pnpm', regex: /\b(npm|npx|yarn|pnpm)\b/ },
	{ label: 'tsx/jsx', regex: /\.(tsx|jsx)\b/ },
	{ label: 'CommonJS require', regex: /\brequire\s*\(/ },
	{ label: 'module.exports', regex: /module\.exports/ },
	{ label: 'React', regex: /from\s+['"]react['"]/ }
];
const SKIP_DIRS = new Set(['node_modules', 'build', '.svelte-kit', 'data', 'target', 'gen']);
// Dokumentasi boleh menyebut larangan; biner (ikon/aset) tidak dipindai teks.
const SKIP_EXTENSIONS = [
	'.md',
	'.png',
	'.ico',
	'.icns',
	'.gif',
	'.jpg',
	'.jpeg',
	'.webp',
	'.db',
	'.lock'
];

function* walk(path: string): Generator<string> {
	const stat = statSync(path);
	if (stat.isFile()) {
		yield path;
		return;
	}
	for (const entry of readdirSync(path)) {
		if (SKIP_DIRS.has(entry)) continue;
		yield* walk(join(path, entry));
	}
}

let failures = 0;
for (const root of ROOTS) {
	for (const file of walk(root)) {
		if (file.endsWith('cek-larangan.ts')) continue;
		if (SKIP_EXTENSIONS.some((ext) => file.endsWith(ext))) continue;
		const content = readFileSync(file, 'utf8').replaceAll(
			/package-lock\.json|yarn\.lock|pnpm-lock\.yaml/g,
			''
		);
		for (const { label, regex } of PATTERNS) {
			if (regex.test(content)) {
				console.error(`TERLARANG (${label}): ${file}`);
				failures++;
			}
		}
	}
}
for (const lockfile of ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb']) {
	try {
		statSync(lockfile);
		console.error(`TERLARANG (lockfile asing): ${lockfile}`);
		failures++;
	} catch {
		// tidak ada, bagus
	}
}
if (failures > 0) process.exit(1);
console.log('Cek larangan bersih: hanya Bun, tanpa tsx/jsx/CommonJS/React.');
