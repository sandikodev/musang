import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { daemonCommand, daemonPort, looksLikeDaemon } from './daemon';

function setup() {
	const dir = mkdtempSync(join(tmpdir(), 'musang-daemon-'));
	const out: string[] = [];
	return { dir, out, io: { out: (t: string) => out.push(t), json: false } };
}

const healthy = (async () => Response.json({ ok: true })) as unknown as typeof fetch;
const unhealthy = (async () => {
	throw new Error('refused');
}) as unknown as typeof fetch;

describe('musang daemon (deps stub)', () => {
	test('port dari MUSANG_DAEMON_PORT/PORT, tidak valid ditolak', () => {
		expect(daemonPort({})).toBe(3000);
		expect(daemonPort({ PORT: '4173' })).toBe(4173);
		expect(daemonPort({ MUSANG_DAEMON_PORT: '9999', PORT: '4173' })).toBe(9999);
		expect(() => daemonPort({ MUSANG_DAEMON_PORT: 'abc' })).toThrow('tidak valid');
	});

	test('status tidak berjalan jujur, logs kosong jujur, stop idempoten', async () => {
		const { dir, out, io } = setup();
		const env = { MUSANG_DATA_DIR: dir };
		expect(await daemonCommand('status', env, io, { fetchFn: unhealthy })).toBe(1);
		expect(out.join('\n')).toContain('tidak berjalan');
		expect(await daemonCommand('logs', env, io, { fetchFn: unhealthy })).toBe(1);
		expect(await daemonCommand('stop', env, io, { fetchFn: unhealthy })).toBe(0);
	});

	test('healthz menjawab tanpa pidfile = berjalan tapi tidak dikelola; stop menolak', async () => {
		const { dir, out, io } = setup();
		const env = { MUSANG_DATA_DIR: dir };
		expect(await daemonCommand('status', env, io, { fetchFn: healthy })).toBe(0);
		expect(out.join('\n')).toContain('tidak dikelola CLI');
		expect(await daemonCommand('stop', env, io, { fetchFn: healthy })).toBe(1);
		expect(await daemonCommand('start', env, io, { fetchFn: healthy })).toBe(0);
		expect(out.join('\n')).toContain('tidak menjalankan duplikat');
	});

	test('pid reuse: start-time /proc beda atau cmdline asing ditolak dibunuh', async () => {
		const { dir, io } = setup();
		const env = { MUSANG_DATA_DIR: dir };
		// Pid proses test sendiri hidup, tetapi catatan pidfile bukan miliknya.
		expect(
			looksLikeDaemon({
				pid: process.pid,
				startedAt: 'x',
				command: 'bun /path/server/build',
				procStart: '1'
			})
		).toBe(false);
		// Pid proses lain yang hidup, tetapi start-time tercatat beda.
		const child = Bun.spawn(['sleep', '5']);
		try {
			writeFileSync(
				join(dir, 'daemon.pid.json'),
				JSON.stringify({
					pid: child.pid,
					startedAt: 'x',
					command: 'bun /path/server/build',
					procStart: '1'
				})
			);
			let killed = 0;
			await expect(
				daemonCommand('stop', env, io, {
					fetchFn: unhealthy,
					killFn: () => {
						killed++;
					}
				})
			).rejects.toThrow('menolak membunuhnya');
			expect(killed).toBe(0);
		} finally {
			child.kill();
		}
	});

	test('start menulis pidfile, status sehat, stop SIGTERM membersihkan', async () => {
		const { dir, out, io } = setup();
		const env = { MUSANG_DATA_DIR: dir, MUSANG_SERVER_CMD: 'bun /stub/server.ts' };
		let aliveNow = true;
		const signals: string[] = [];
		const deps = {
			fetchFn: healthy,
			spawnFn: () => 424242,
			aliveFn: () => aliveNow,
			// Pid stub tidak ada di /proc; identitas dinyatakan stub secara
			// eksplisit, bukan dipercaya diam-diam dari pidfile.
			looksLikeFn: () => true,
			killFn: (_pid: number, signal: string) => {
				signals.push(signal);
				aliveNow = false;
			},
			sleepFn: async () => {}
		};
		// Healthz stub langsung sehat akan membuat start mengira daemon
		// asing; pakai fetch yang sehat hanya setelah spawn.
		let spawned = false;
		deps.fetchFn = (async () => {
			if (!spawned) throw new Error('refused');
			return Response.json({ ok: true });
		}) as unknown as typeof fetch;
		deps.spawnFn = () => {
			spawned = true;
			return 424242;
		};
		expect(await daemonCommand('start', env, io, deps)).toBe(0);
		expect(readFileSync(join(dir, 'daemon.pid.json'), 'utf8')).toContain('424242');
		expect(await daemonCommand('status', env, { ...io, json: true }, deps)).toBe(0);
		expect(out.join('\n')).toContain('"managed": true');
		// aliveFn stub menyatakan hidup sampai SIGTERM.
		expect(await daemonCommand('stop', env, io, deps)).toBe(0);
		expect(signals).toEqual(['SIGTERM']);
	});
});

describe('identitas pid daemon', () => {
	test('substring cmdline tidak cukup; pid 1/sendiri ditolak', () => {
		// 'daemon.test' adalah substring path file test di cmdline proses
		// ini, tetapi bukan komponen path argumen mana pun.
		expect(
			looksLikeDaemon({ pid: process.pid, startedAt: 'x', command: 'bun /x/daemon.test' })
		).toBe(false);
		expect(looksLikeDaemon({ pid: 1, startedAt: 'x', command: 'musang-server' })).toBe(false);
	});

	test('identitas berubah setelah SIGTERM: SIGKILL ditolak', async () => {
		const { dir, out, io } = setup();
		const env = { MUSANG_DATA_DIR: dir };
		writeFileSync(
			join(dir, 'daemon.pid.json'),
			JSON.stringify({ pid: 424243, startedAt: 'x', command: 'musang-server' })
		);
		const signals: string[] = [];
		let identityChecks = 0;
		const code = await daemonCommand('stop', env, io, {
			fetchFn: unhealthy,
			aliveFn: () => true,
			// state() + cek pra-SIGTERM lolos; cek pra-SIGKILL gagal.
			looksLikeFn: () => ++identityChecks <= 2,
			killFn: (_pid: number, signal: string) => signals.push(signal),
			sleepFn: async () => {}
		});
		expect(code).toBe(1);
		expect(signals).toEqual(['SIGTERM']);
		expect(out.join('\n')).toContain('menolak SIGKILL');
	});
});

describe('musang daemon (proses stub nyata)', () => {
	test('start/status/logs/restart/stop server Bun stub lewat MUSANG_SERVER_CMD', async () => {
		const { dir, out, io } = setup();
		const stub = join(dir, 'stub-server.ts');
		writeFileSync(
			stub,
			[
				"console.log('stub-daemon-siap');",
				'Bun.serve({ hostname: "127.0.0.1", port: Number(process.env.PORT),',
				'  fetch: () => Response.json({ ok: true }) });'
			].join('\n')
		);
		const port = 21000 + Math.floor(Math.random() * 5000);
		const env = {
			MUSANG_DATA_DIR: dir,
			MUSANG_SERVER_CMD: `bun ${stub}`,
			MUSANG_DAEMON_PORT: String(port)
		};
		try {
			expect(await daemonCommand('start', env, io)).toBe(0);
			expect(await daemonCommand('status', env, io)).toBe(0);
			expect(out.join('\n')).toContain('Daemon berjalan');
			expect(await daemonCommand('logs', env, io)).toBe(0);
			expect(out.join('\n')).toContain('stub-daemon-siap');
			expect(await daemonCommand('restart', env, io)).toBe(0);
			expect(await daemonCommand('status', env, io)).toBe(0);
		} finally {
			await daemonCommand('stop', env, io).catch(() => 1);
		}
		expect(await daemonCommand('status', env, io)).toBe(1);
	}, 20000);
});
