import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Membuat ikon PWA PNG (192/512 + maskable) tanpa dependensi gambar:
 * piksel digambar langsung, PNG di-encode dengan deflate bawaan Bun.
 * Jalankan ulang bila ikon berubah: bun run ikon:buat
 */

const TEAL: [number, number, number, number] = [15, 118, 110, 255];
const WHITE: [number, number, number, number] = [255, 255, 255, 255];
const TRANSPARENT: [number, number, number, number] = [0, 0, 0, 0];

function pixel(x: number, y: number, size: number, maskable: boolean) {
	const nx = x / size;
	const ny = y / size;
	if (!maskable) {
		// Sudut membulat untuk ikon biasa; maskable harus full-bleed.
		const radius = 0.22;
		const cx = Math.min(nx, 1 - nx);
		const cy = Math.min(ny, 1 - ny);
		if (cx < radius && cy < radius) {
			const dx = radius - cx;
			const dy = radius - cy;
			if (dx * dx + dy * dy > radius * radius) return TRANSPARENT;
		}
	}
	const scale = maskable ? 0.78 : 1;
	const dx = (nx - 0.5) / scale;
	const dy = (ny - 0.5) / scale;
	const distance = Math.sqrt(dx * dx + dy * dy);
	if (distance < 0.085) return WHITE;
	if (distance > 0.215 && distance < 0.31) return WHITE;
	return TEAL;
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	crcTable[n] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
	return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
	const out = new Uint8Array(12 + data.length);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length, false);
	out.set(new TextEncoder().encode(type), 4);
	out.set(data, 8);
	view.setUint32(8 + data.length, crc32(out.slice(4, 8 + data.length)), false);
	return out;
}

function encodePng(size: number, maskable: boolean): Uint8Array {
	const raw = new Uint8Array(size * (1 + size * 4));
	let offset = 0;
	for (let y = 0; y < size; y++) {
		raw[offset++] = 0;
		for (let x = 0; x < size; x++) {
			const [r, g, b, a] = pixel(x, y, size, maskable);
			raw[offset++] = r;
			raw[offset++] = g;
			raw[offset++] = b;
			raw[offset++] = a;
		}
	}
	const ihdr = new Uint8Array(13);
	const view = new DataView(ihdr.buffer);
	view.setUint32(0, size, false);
	view.setUint32(4, size, false);
	ihdr[8] = 8;
	ihdr[9] = 6;
	const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
	const parts = [
		signature,
		chunk('IHDR', ihdr),
		chunk('IDAT', Bun.deflateSync(raw)),
		chunk('IEND', new Uint8Array(0))
	];
	const total = parts.reduce((sum, part) => sum + part.length, 0);
	const out = new Uint8Array(total);
	let position = 0;
	for (const part of parts) {
		out.set(part, position);
		position += part.length;
	}
	return out;
}

const targets: { file: string; size: number; maskable: boolean }[] = [
	{ file: 'icon-192.png', size: 192, maskable: false },
	{ file: 'icon-512.png', size: 512, maskable: false },
	{ file: 'icon-maskable-512.png', size: 512, maskable: true }
];
for (const target of targets) {
	writeFileSync(
		join(process.cwd(), 'static', target.file),
		encodePng(target.size, target.maskable)
	);
	console.log(`static/${target.file}`);
}
