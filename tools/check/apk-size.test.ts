import { describe, expect, test } from 'bun:test';
import { categorize, parseZipEntries } from './apk-size';

// Bangun zip minimal (stored) untuk menguji parser central directory.
function makeZip(files: { name: string; data: string }[]): Buffer {
	const locals: Buffer[] = [];
	const centrals: Buffer[] = [];
	let offset = 0;
	for (const f of files) {
		const name = Buffer.from(f.name);
		const data = Buffer.from(f.data);
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt32LE(data.length, 18);
		local.writeUInt32LE(data.length, 22);
		local.writeUInt16LE(name.length, 26);
		locals.push(local, name, data);

		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt32LE(data.length, 20);
		central.writeUInt32LE(data.length, 24);
		central.writeUInt16LE(name.length, 28);
		central.writeUInt32LE(offset, 42);
		centrals.push(central, name);
		offset += 30 + name.length + data.length;
	}
	const centralSize = centrals.reduce((sum, b) => sum + b.length, 0);
	const eocd = Buffer.alloc(22);
	eocd.writeUInt32LE(0x06054b50, 0);
	eocd.writeUInt16LE(files.length, 8);
	eocd.writeUInt16LE(files.length, 10);
	eocd.writeUInt32LE(centralSize, 12);
	eocd.writeUInt32LE(offset, 16);
	return Buffer.concat([...locals, ...centrals, eocd]);
}

describe('parseZipEntries + categorize', () => {
	test('membaca entri dan mengelompokkan isi APK', () => {
		const zip = makeZip([
			{ name: 'lib/arm64-v8a/libmusang_lib.so', data: 'x'.repeat(100) },
			{ name: 'classes.dex', data: 'y'.repeat(50) },
			{ name: 'res/mipmap/ic_launcher.png', data: 'z'.repeat(10) },
			{ name: 'assets/index.html', data: 'a'.repeat(5) }
		]);
		const entries = parseZipEntries(zip);
		expect(entries).toHaveLength(4);
		const totals = categorize(entries);
		expect(totals.get('native lib (.so)')).toBe(100);
		expect(totals.get('dex (Kotlin/AndroidX)')).toBe(50);
		expect(totals.get('resource')).toBe(10);
		expect(totals.get('assets (shell)')).toBe(5);
	});

	test('menolak bukan zip', () => {
		expect(() => parseZipEntries(Buffer.from('bukan zip sama sekali......'))).toThrow();
	});
});
