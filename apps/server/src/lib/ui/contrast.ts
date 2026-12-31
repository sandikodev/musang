/**
 * Logika murni kontras WCAG untuk menjaga token semantik tetap AA.
 * Dipakai test token (contrast.test.ts) yang membaca tokens.css + app.css,
 * jadi palet tidak bisa melenceng diam-diam saat token diubah.
 */

function channel(hex: string): [number, number, number] {
	const bersih = hex.trim().replace(/^#/, '');
	if (!/^[0-9a-fA-F]{6}$/.test(bersih)) throw new Error(`Bukan hex 6 digit: ${hex}`);
	return [0, 2, 4].map((i) => Number.parseInt(bersih.slice(i, i + 2), 16)) as [
		number,
		number,
		number
	];
}

function luminance(hex: string): number {
	const [r, g, b] = channel(hex).map((value) => {
		const s = value / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rasio kontras WCAG dua warna hex, 1–21. */
export function contrastRatio(a: string, b: string): number {
	const [terang, gelap] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (terang + 0.05) / (gelap + 0.05);
}

/** Campur `fraction` warna a ke warna b (tint badge/alert 10%). */
export function mixHex(a: string, b: string, fraction: number): string {
	const ca = channel(a);
	const cb = channel(b);
	const hasil = ca.map((value, i) =>
		Math.round(value * fraction + (cb[i] as number) * (1 - fraction))
			.toString(16)
			.padStart(2, '0')
	);
	return `#${hasil.join('')}`;
}

/** Semua blok `:root { ... }` berurutan: [terang, gelap] di app.css. */
export function parseRootVariables(css: string): Map<string, string>[] {
	const blocks: Map<string, string>[] = [];
	for (const match of css.matchAll(/:root\s*\{([^}]*)\}/g)) {
		const vars = new Map<string, string>();
		for (const decl of (match[1] as string).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
			vars.set(decl[1] as string, (decl[2] as string).trim());
		}
		blocks.push(vars);
	}
	return blocks;
}

/** Ikuti rantai var(--x) sampai nilai hex akhir. */
export function resolveVariable(vars: Map<string, string>, name: string): string {
	let value = vars.get(name);
	if (value === undefined) throw new Error(`Variabel token tidak ada: ${name}`);
	for (let depth = 0; depth < 10; depth++) {
		const ref = /^var\((--[\w-]+)\)$/.exec(value);
		if (!ref) return value;
		const next = vars.get(ref[1] as string);
		if (next === undefined) throw new Error(`Variabel token tidak ada: ${ref[1]}`);
		value = next;
	}
	throw new Error(`Rantai var terlalu dalam: ${name}`);
}
