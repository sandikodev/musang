// Gate ukuran APK test + rincian isi (native lib, dex, resource, aset).
// Latar: APK test.1 membengkak 118 MiB karena .so debug 111 MiB tersimpan
// mentah; gate ini membuat regresi seperti itu gagal di CI, bukan rilis.
// Pakai: bun tools/check/apk-size.ts <apk> [budgetMiB]
import { readFileSync, statSync } from 'node:fs';

export interface ApkEntry {
	name: string;
	compressed: number;
	uncompressed: number;
}

export function parseZipEntries(buf: Buffer): ApkEntry[] {
	// End of central directory: tanda tangan PK\x05\x06, cari dari belakang.
	let eocd = -1;
	for (let i = buf.length - 22; i >= 0; i--) {
		if (buf.readUInt32LE(i) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error('bukan file zip/APK (EOCD tidak ditemukan)');
	const count = buf.readUInt16LE(eocd + 10);
	let offset = buf.readUInt32LE(eocd + 16);
	const entries: ApkEntry[] = [];
	for (let n = 0; n < count; n++) {
		if (buf.readUInt32LE(offset) !== 0x02014b50) {
			throw new Error('central directory zip rusak');
		}
		const compressed = buf.readUInt32LE(offset + 20);
		const uncompressed = buf.readUInt32LE(offset + 24);
		const nameLen = buf.readUInt16LE(offset + 28);
		const extraLen = buf.readUInt16LE(offset + 30);
		const commentLen = buf.readUInt16LE(offset + 32);
		const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
		entries.push({ name, compressed, uncompressed });
		offset += 46 + nameLen + extraLen + commentLen;
	}
	return entries;
}

export function categorize(entries: ApkEntry[]): Map<string, number> {
	const totals = new Map<string, number>();
	for (const e of entries) {
		const category = e.name.startsWith('lib/')
			? 'native lib (.so)'
			: /^classes\d*\.dex$/.test(e.name)
				? 'dex (Kotlin/AndroidX)'
				: e.name.startsWith('res/') || e.name === 'resources.arsc'
					? 'resource'
					: e.name.startsWith('assets/')
						? 'assets (shell)'
						: 'lainnya';
		totals.set(category, (totals.get(category) ?? 0) + e.compressed);
	}
	return totals;
}

const mib = (bytes: number) => `${(bytes / 1048576).toFixed(2)} MiB`;

if (import.meta.main) {
	const path = process.argv[2];
	if (!path) throw new Error('pakai: bun tools/check/apk-size.ts <apk> [budgetMiB]');
	const budgetMiB = Number(process.argv[3] ?? '25');
	const size = statSync(path).size;
	const entries = parseZipEntries(readFileSync(path));
	console.log(`APK: ${path}`);
	console.log(`Ukuran total: ${size} B (${mib(size)}), budget ${budgetMiB} MiB`);
	for (const [category, bytes] of [...categorize(entries)].sort((a, b) => b[1] - a[1])) {
		console.log(`  ${category}: ${mib(bytes)} terkompresi`);
	}
	for (const e of [...entries].sort((a, b) => b.compressed - a.compressed).slice(0, 5)) {
		console.log(`  terbesar: ${e.name} ${mib(e.compressed)} (mentah ${mib(e.uncompressed)})`);
	}
	if (size > budgetMiB * 1048576) {
		console.error(
			`::error::APK ${mib(size)} melebihi budget ${budgetMiB} MiB — periksa .so debug/ABI/kompresi`
		);
		process.exit(1);
	}
	console.log('Gate ukuran APK lolos.');
}
