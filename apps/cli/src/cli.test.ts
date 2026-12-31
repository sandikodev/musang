import { describe, expect, test } from 'bun:test';
import { parseArgs, run } from './cli';

const statusBody = {
	version: 1,
	generatedAt: '2026-12-31T12:00:00.000Z',
	accounts: [
		{
			label: 'inti',
			plan: 'Free',
			claimed: true,
			status: 'siap',
			quotaState: 'aman',
			usedPercent: 10,
			remainingPercent: 90,
			resetAt: '2027-01-07T00:29:00.000Z',
			lastSeenAt: '2026-12-31T12:00:00.000Z'
		}
	],
	bestAccount: { label: 'inti', remainingPercent: 90, resetAt: '2027-01-07T00:29:00.000Z' },
	counts: { total: 1, withData: 1, stale: 0, critical: 0 }
};

function io(fetchFn: typeof fetch, env: Record<string, string | undefined> = {}) {
	const out: string[] = [];
	const err: string[] = [];
	return {
		out,
		err,
		options: {
			out: (t: string) => out.push(t),
			err: (t: string) => err.push(t),
			env: { MUSANG_TOKEN: 'token-uji', ...env },
			fetchFn
		}
	};
}

describe('parseArgs', () => {
	test('perintah, --json, --url dan env', () => {
		expect(parseArgs(['status', '--json'], {})).toEqual({
			command: 'status',
			json: true,
			url: 'http://127.0.0.1:3000'
		});
		expect(parseArgs(['best', '--url=https://x.id'], { MUSANG_URL: 'https://y.id' }).url).toBe(
			'https://x.id'
		);
		expect(() => parseArgs(['ngawur'], {})).toThrow('tidak dikenal');
		expect(() => parseArgs(['status', '--token', 'bocor'], {})).toThrow('tidak dikenal');
	});
});

describe('run', () => {
	test('status mengirim bearer dari env dan menampilkan ringkasan', async () => {
		let seenAuth = '';
		const fetchFn = (async (_url: string, init?: RequestInit) => {
			seenAuth = String((init?.headers as Record<string, string>)?.authorization ?? '');
			return Response.json(statusBody);
		}) as unknown as typeof fetch;
		const { out, options } = io(fetchFn);
		expect(await run(['status'], options)).toBe(0);
		expect(seenAuth).toBe('Bearer token-uji');
		expect(out.join('\n')).toContain('Paling siap: inti');
	});

	test('tanpa token gagal manusiawi, stub jujur exit 2', async () => {
		const fetchFn = (async () => Response.json(statusBody)) as unknown as typeof fetch;
		const noToken = io(fetchFn, { MUSANG_TOKEN: undefined });
		expect(await run(['accounts'], noToken.options)).toBe(1);
		expect(noToken.err.join('\n')).toContain('MUSANG_TOKEN belum diisi');
		const stub = io(fetchFn);
		expect(await run(['restart'], stub.options)).toBe(2);
		expect(stub.err.join('\n')).toContain('belum tersedia');
	});

	test('daemon menolak diteruskan pesannya', async () => {
		const fetchFn = (async () =>
			Response.json(
				{ error: 'Token permukaan tidak valid.' },
				{ status: 401 }
			)) as unknown as typeof fetch;
		const { err, options } = io(fetchFn);
		expect(await run(['best'], options)).toBe(1);
		expect(err.join('\n')).toContain('tidak valid');
	});
});
