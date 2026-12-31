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
			url: 'http://127.0.0.1:3000',
			rest: [],
			from: '',
			to: '',
			profile: ''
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

	test('tanpa token gagal manusiawi, mcp salah pakai exit 2', async () => {
		const fetchFn = (async () => Response.json(statusBody)) as unknown as typeof fetch;
		const noToken = io(fetchFn, { MUSANG_TOKEN: undefined });
		expect(await run(['accounts'], noToken.options)).toBe(1);
		expect(noToken.err.join('\n')).toContain('MUSANG_TOKEN belum diisi');
		const stub = io(fetchFn);
		expect(await run(['mcp'], stub.options)).toBe(2);
		expect(stub.err.join('\n')).toContain('musang mcp serve');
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

	test('send memakai token bridge, label diterjemahkan, isi dari stdin', async () => {
		const seen: { url: string; auth: string; body: string }[] = [];
		const fetchFn = (async (url: string, init?: RequestInit) => {
			seen.push({
				url: String(url),
				auth: String((init?.headers as Record<string, string>)?.authorization ?? ''),
				body: String(init?.body ?? '')
			});
			if (String(url).endsWith('/api/v1/personas')) {
				return Response.json({
					personas: [
						{
							profileId: 'p-a',
							label: 'a',
							name: 'A',
							role: '',
							skills: [],
							presence: 'online',
							registered: true
						},
						{
							profileId: 'p-b',
							label: 'b',
							name: 'B',
							role: '',
							skills: [],
							presence: 'basi',
							registered: true
						}
					]
				});
			}
			return Response.json({ handoff: { id: 'h1' }, duplicate: false }, { status: 201 });
		}) as unknown as typeof fetch;
		const { out, options } = io(fetchFn, { MUSANG_BRIDGE_TOKEN: 'token-bridge-uji' });
		const code = await run(['send', '--from', 'a', '--to', 'b', 'Judul', 'tugas'], {
			...options,
			readStdin: async () => 'isi rahasia dari stdin'
		});
		expect(code).toBe(0);
		expect(out.join('\n')).toContain('terkirim');
		expect(seen[1]?.auth).toBe('Bearer token-bridge-uji');
		expect(seen[1]?.body).toContain('isi rahasia dari stdin');
		expect(seen[1]?.body).toContain('p-b');
	});

	test('daemon status adalah status proses, status tetap status akun', async () => {
		const fetchFn = (async () => {
			throw new Error('refused');
		}) as unknown as typeof fetch;
		const { out, options } = io(fetchFn, { MUSANG_DATA_DIR: '/tmp/musang-cli-test-kosong' });
		expect(await run(['daemon', 'status'], options)).toBe(1);
		expect(out.join('\n')).toContain('Daemon tidak berjalan');
		const help = io(fetchFn);
		expect(await run(['help'], help.options)).toBe(0);
		expect(help.out.join('\n')).toContain('musang status tetap status akun');
	});

	test('mcp serve http meneruskan transport ke perintah MCP', async () => {
		const fetchFn = (async () => Response.json(statusBody)) as unknown as typeof fetch;
		const { options } = io(fetchFn, { MUSANG_MCP_CMD: 'bun /repo/apps/mcp/src/main.ts' });
		let seen: string[] = [];
		const code = await run(['mcp', 'serve', 'http'], {
			...options,
			mcpSpawnFn: async (command) => {
				seen = command;
				return 0;
			}
		});
		expect(code).toBe(0);
		expect(seen).toEqual(['bun', '/repo/apps/mcp/src/main.ts', 'serve', 'http']);
	});
});
