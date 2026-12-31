import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio, mixHex, parseRootVariables, resolveVariable } from './contrast';

const appCss = readFileSync(join(import.meta.dir, '../../app.css'), 'utf8');
const tokensCss = readFileSync(
	join(import.meta.dir, '../../../../../packages/brand/tokens.css'),
	'utf8'
);
const primitives = parseRootVariables(tokensCss)[0] ?? new Map();
const [lightVars, darkVars] = parseRootVariables(appCss);

function theme(vars: Map<string, string> | undefined) {
	const merged = new Map([...primitives, ...(vars ?? [])]);
	return (name: string) => resolveVariable(merged, name);
}

// Pasangan teks utama semantik wajib AA (>= 4,5:1), termasuk teks status
// di atas tint 10%-nya sendiri di kartu (badge/alert), terang dan gelap.
const TEXT_PAIRS: [string, string][] = [
	['--text', '--surface'],
	['--text', '--surface-raised'],
	['--text-muted', '--surface'],
	['--text-muted', '--surface-raised'],
	['--accent-text', '--surface'],
	['--accent-text', '--surface-raised'],
	['--on-accent', '--accent'],
	['--on-danger', '--danger'],
	['--danger', '--surface-raised'],
	['--warning', '--surface-raised'],
	['--success', '--surface-raised'],
	['--stale', '--surface-raised']
];
const TINTED = ['--danger', '--warning', '--success', '--stale', '--accent-text'];
// Border input/kartu adalah non-teks: wajib >= 3:1 (WCAG 1.4.11).
const BORDER_PAIRS: [string, string][] = [
	['--border', '--surface'],
	['--border', '--surface-raised'],
	['--border-strong', '--surface-raised']
];

describe('kontras token semantik', () => {
	test('rasio dasar hitam/putih 21:1', () => {
		expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
	});

	for (const [nama, vars] of [
		['terang', lightVars],
		['gelap', darkVars]
	] as const) {
		test(`tema ${nama}: teks AA, tint status AA, border non-teks >= 3:1`, () => {
			const get = theme(vars);
			for (const [fg, bg] of TEXT_PAIRS) {
				expect(contrastRatio(get(fg), get(bg)), `${fg} di ${bg}`).toBeGreaterThanOrEqual(4.5);
			}
			for (const fg of TINTED) {
				const tint = mixHex(get(fg), get('--surface-raised'), 0.1);
				expect(contrastRatio(get(fg), tint), `${fg} di tint-nya`).toBeGreaterThanOrEqual(4.5);
				const tintSurface = mixHex(get(fg), get('--surface'), 0.1);
				expect(contrastRatio(get(fg), tintSurface), `${fg} di tint surface`).toBeGreaterThanOrEqual(
					4.5
				);
			}
			for (const [fg, bg] of BORDER_PAIRS) {
				expect(contrastRatio(get(fg), get(bg)), `${fg} di ${bg}`).toBeGreaterThanOrEqual(3);
			}
		});
	}
});
