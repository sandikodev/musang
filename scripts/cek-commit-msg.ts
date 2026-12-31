import { readFileSync } from 'node:fs';

const file = process.argv[2];
const message = file ? (readFileSync(file, 'utf8').split('\n')[0] ?? '') : '';
const pattern = /^(feat|fix|docs|refactor|test|chore|ci|build|perf|style)(\(.+\))?!?: .+/;
if (!pattern.test(message)) {
	console.error('Pesan commit harus Conventional Commits, mis. "feat: tambah check-in".');
	process.exit(1);
}
