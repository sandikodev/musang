// Pengelolaan proses gateway lokal untuk `musang gateway ...`.
// Gateway adalah proses terpisah (musang-gateway / apps/gateway); CLI hanya
// start/stop/status/logs lewat pidfile + log file di data dir pengguna dan
// cek /healthz loopback. Token/key tetap hanya dari env proses gateway.
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DaemonError } from './client';

export interface GatewayPaths {
	dir: string;
	pidFile: string;
	logFile: string;
}

export function gatewayPaths(env: Record<string, string | undefined>): GatewayPaths {
	const dir =
		env.MUSANG_DATA_DIR?.trim() ||
		join(env.XDG_DATA_HOME?.trim() || join(homedir(), '.local', 'share'), 'musang');
	return { dir, pidFile: join(dir, 'gateway.pid.json'), logFile: join(dir, 'gateway.log') };
}

export function gatewayPort(env: Record<string, string | undefined>): number {
	const port = Number(env.MUSANG_GATEWAY_PORT ?? '8787');
	return Number.isInteger(port) && port > 0 && port <= 65535 ? port : 8787;
}

interface PidRecord {
	pid: number;
	startedAt: string;
	command: string;
}

function readPid(paths: GatewayPaths): PidRecord | null {
	try {
		const parsed: unknown = JSON.parse(readFileSync(paths.pidFile, 'utf8'));
		if (parsed && typeof parsed === 'object' && 'pid' in parsed) {
			const record = parsed as PidRecord;
			if (Number.isInteger(record.pid) && record.pid > 0) return record;
		}
	} catch {
		// Pidfile tidak ada/rusak = gateway dianggap tidak berjalan dari CLI.
	}
	return null;
}

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

// Cegah membunuh proses lain yang memakai ulang pid: bila /proc terbaca,
// cmdline harus menyebut gateway; bila tidak terbaca (Termux sebagian),
// percayai pidfile milik pengguna sendiri.
function looksLikeGateway(pid: number): boolean {
	try {
		const cmdline = readFileSync(`/proc/${pid}/cmdline`, 'utf8');
		return cmdline.includes('gateway');
	} catch {
		return true;
	}
}

export interface GatewayDeps {
	spawnFn?: (command: string[], env: Record<string, string | undefined>, logFile: string) => number;
	killFn?: (pid: number) => void;
	fetchFn?: typeof fetch;
	sleepFn?: (ms: number) => Promise<void>;
}

function defaultSpawn(
	command: string[],
	env: Record<string, string | undefined>,
	logFile: string
): number {
	appendFileSync(logFile, `\n--- musang gateway start ${new Date().toISOString()} ---\n`);
	const child = Bun.spawn(command, {
		env: { ...process.env, ...env },
		stdout: Bun.file(logFile),
		stderr: Bun.file(logFile),
		stdin: 'ignore'
	});
	child.unref();
	return child.pid;
}

async function health(
	env: Record<string, string | undefined>,
	deps: GatewayDeps
): Promise<{ ok: boolean; configured?: boolean }> {
	const fetchFn = deps.fetchFn ?? fetch;
	try {
		const response = await fetchFn(`http://127.0.0.1:${gatewayPort(env)}/healthz`, {
			signal: AbortSignal.timeout(3000)
		});
		if (!response.ok) return { ok: false };
		const body = (await response.json().catch(() => ({}))) as { configured?: unknown };
		return { ok: true, configured: body.configured === true };
	} catch {
		return { ok: false };
	}
}

export async function gatewayCommand(
	sub: string,
	env: Record<string, string | undefined>,
	io: { out: (text: string) => void; json: boolean },
	deps: GatewayDeps = {}
): Promise<number> {
	const paths = gatewayPaths(env);
	const record = readPid(paths);
	const running = record !== null && alive(record.pid);

	if (sub === 'status') {
		const probe = await health(env, deps);
		const payload = {
			running: running || probe.ok,
			pid: running ? record.pid : null,
			port: gatewayPort(env),
			healthz: probe.ok,
			modelKeyConfigured: probe.configured ?? null,
			logFile: paths.logFile
		};
		io.out(
			io.json
				? JSON.stringify(payload, null, 2)
				: payload.running
					? `Gateway berjalan di 127.0.0.1:${payload.port}${payload.pid ? ` (pid ${payload.pid})` : ''}, healthz ${probe.ok ? 'ok' : 'tidak menjawab'}, key PAYG ${probe.configured ? 'terisi' : 'belum terisi/tidak diketahui'}.`
					: `Gateway tidak berjalan. Start dengan: musang gateway start (log: ${paths.logFile}).`
		);
		return payload.running ? 0 : 1;
	}

	if (sub === 'logs') {
		if (!existsSync(paths.logFile)) {
			io.out('Belum ada log gateway. Start dulu: musang gateway start.');
			return 1;
		}
		const lines = readFileSync(paths.logFile, 'utf8').trimEnd().split('\n');
		io.out(lines.slice(-100).join('\n'));
		return 0;
	}

	if (sub === 'stop' || sub === 'restart') {
		if (running && record) {
			if (!looksLikeGateway(record.pid)) {
				throw new DaemonError(
					`Pid ${record.pid} di pidfile bukan proses gateway; menolak membunuhnya. Periksa ${paths.pidFile}.`
				);
			}
			(deps.killFn ?? ((pid: number) => process.kill(pid, 'SIGTERM')))(record.pid);
			const sleep = deps.sleepFn ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
			for (let i = 0; i < 20 && alive(record.pid); i++) await sleep(100);
		}
		rmSync(paths.pidFile, { force: true });
		if (sub === 'stop') {
			io.out(running ? 'Gateway dihentikan.' : 'Gateway memang tidak berjalan.');
			return 0;
		}
	}

	if (sub === 'start' || sub === 'restart') {
		if (sub === 'start' && running && record) {
			io.out(`Gateway sudah berjalan (pid ${record.pid}, port ${gatewayPort(env)}).`);
			return 0;
		}
		mkdirSync(paths.dir, { recursive: true });
		if (!existsSync(paths.logFile)) writeFileSync(paths.logFile, '');
		const command = env.MUSANG_GATEWAY_CMD?.trim()
			? env.MUSANG_GATEWAY_CMD.trim().split(/\s+/)
			: ['musang-gateway'];
		let pid: number;
		try {
			pid = (deps.spawnFn ?? defaultSpawn)(command, env, paths.logFile);
		} catch {
			throw new DaemonError(
				'Gagal menjalankan musang-gateway. Dari repo: bun run gateway:serve, atau set MUSANG_GATEWAY_CMD, mis. "bun /path/repo/apps/gateway/src/main.ts".'
			);
		}
		writeFileSync(
			paths.pidFile,
			JSON.stringify({ pid, startedAt: new Date().toISOString(), command: command.join(' ') })
		);
		const sleep = deps.sleepFn ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
		for (let i = 0; i < 30; i++) {
			if ((await health(env, deps)).ok) {
				io.out(
					`Gateway berjalan di http://127.0.0.1:${gatewayPort(env)} (pid ${pid}). Harness menunjuk base URL itu dengan token lokal MUSANG_GATEWAY_TOKEN.`
				);
				return 0;
			}
			await sleep(200);
		}
		io.out(
			`Gateway start (pid ${pid}) tetapi healthz belum menjawab. Periksa log: musang gateway logs.`
		);
		return 1;
	}

	throw new DaemonError(
		'Penggunaan: musang gateway <start|stop|restart|status|logs>. Untuk produksi jangka panjang systemd/Docker juga sah; pidfile ini untuk proses lokal/Termux.'
	);
}
