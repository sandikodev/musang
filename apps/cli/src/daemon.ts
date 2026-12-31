// Pengelolaan proses daemon server Musang untuk `musang start|stop|
// restart|logs` dan `musang daemon status` (ADR 0008). Pola sama dengan
// gateway lokal: pidfile + log di data dir pengguna, healthz loopback,
// token/secret server tetap hanya dari env proses server.
//
// Penamaan perintah: `musang status` yang sudah ada adalah status AKUN
// (kuota) dan tidak berubah arti. Status PROSES daemon adalah
// `musang daemon status` agar keduanya tidak bentrok.
import {
	appendFileSync,
	chmodSync,
	closeSync,
	existsSync,
	fstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	readSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DaemonError } from './client';

export interface DaemonPaths {
	dir: string;
	pidFile: string;
	logFile: string;
}

export function daemonPaths(env: Record<string, string | undefined>): DaemonPaths {
	const dir =
		env.MUSANG_DATA_DIR?.trim() ||
		join(env.XDG_DATA_HOME?.trim() || join(homedir(), '.local', 'share'), 'musang');
	return { dir, pidFile: join(dir, 'daemon.pid.json'), logFile: join(dir, 'daemon.log') };
}

export function daemonPort(env: Record<string, string | undefined>): number {
	const raw = env.MUSANG_DAEMON_PORT?.trim() || env.PORT?.trim() || '3000';
	const port = Number(raw);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new DaemonError(`Port daemon tidak valid: ${raw}. Isi MUSANG_DAEMON_PORT 1-65535.`);
	}
	return port;
}

interface PidRecord {
	pid: number;
	startedAt: string;
	command: string;
	/** Start-time /proc saat spawn; membedakan pid asli dari pid daur ulang. */
	procStart?: string;
}

function readPid(paths: DaemonPaths): PidRecord | null {
	try {
		const parsed: unknown = JSON.parse(readFileSync(paths.pidFile, 'utf8'));
		if (parsed && typeof parsed === 'object' && 'pid' in parsed) {
			const record = parsed as PidRecord;
			// Pid 1 dan pid CLI sendiri tidak pernah daemon yang dikelola.
			if (Number.isInteger(record.pid) && record.pid > 1 && record.pid !== process.pid) {
				return record;
			}
		}
	} catch {
		// Pidfile tidak ada/rusak = daemon tidak dikelola CLI ini.
	}
	return null;
}

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// EPERM = proses ada tetapi milik pengguna lain, bukan mati.
		return (error as NodeJS.ErrnoException).code === 'EPERM';
	}
}

/** Field starttime (ke-22) /proc/<pid>/stat; null bila tidak terbaca. */
export function procStartTicks(pid: number): string | null {
	try {
		const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
		// comm dalam kurung bisa mengandung spasi/kurung; field setelah
		// ") " mulai dari state (field 3), jadi starttime ada di indeks 19.
		const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ');
		return fields[19] ?? null;
	} catch {
		return null;
	}
}

/**
 * Cegah membunuh proses lain yang memakai ulang pid: start-time /proc
 * harus sama dengan saat spawn (bila tercatat) dan cmdline harus menyebut
 * perintah server yang tercatat. Bila /proc tidak terbaca (sebagian
 * Termux), percayai pidfile milik pengguna sendiri.
 */
export function looksLikeDaemon(record: PidRecord): boolean {
	if (record.pid <= 1 || record.pid === process.pid) return false;
	if (record.procStart) {
		const current = procStartTicks(record.pid);
		if (current !== null && current !== record.procStart) return false;
	}
	let cmdline: string;
	try {
		cmdline = readFileSync(`/proc/${record.pid}/cmdline`, 'utf8');
	} catch {
		// /proc ada tetapi pid tidak terbaca = proses mati/zombie/hidepid:
		// jangan percaya pidfile. Tanpa /proc sama sekali (macOS/Windows)
		// tidak ada probe; pidfile pengguna sendiri yang dipercaya.
		return !existsSync('/proc/self/cmdline');
	}
	if (!cmdline) return false;
	// Cocokkan komponen path argumen secara persis, bukan substring:
	// token 'build' tidak boleh cocok dengan argumen 'rebuild-tool'.
	const components = new Set(
		cmdline
			.split('\0')
			.filter(Boolean)
			.flatMap((arg) => arg.split('/').filter(Boolean))
	);
	const distinctive = record.command
		.split(/\s+/)
		.map((token) => token.split('/').filter(Boolean).pop() ?? token)
		.filter((token) => token.length > 2 && token !== 'bun');
	if (distinctive.length === 0) return components.has('musang');
	return distinctive.every((token) => components.has(token));
}

export interface DaemonDeps {
	spawnFn?: (command: string[], env: Record<string, string | undefined>, logFile: string) => number;
	killFn?: (pid: number, signal: string) => void;
	aliveFn?: (pid: number) => boolean;
	/** Probe identitas pid; bawaan looksLikeDaemon (/proc). Untuk test stub. */
	looksLikeFn?: (record: PidRecord) => boolean;
	fetchFn?: typeof fetch;
	sleepFn?: (ms: number) => Promise<void>;
}

function defaultSpawn(
	command: string[],
	env: Record<string, string | undefined>,
	logFile: string
): number {
	appendFileSync(logFile, `\n--- musang daemon start ${new Date().toISOString()} ---\n`);
	const child = Bun.spawn(command, {
		env: {
			...process.env,
			...env,
			HOST: env.HOST?.trim() || '127.0.0.1',
			PORT: String(daemonPort(env))
		},
		stdout: Bun.file(logFile),
		stderr: Bun.file(logFile),
		stdin: 'ignore'
	});
	child.unref();
	return child.pid;
}

/** Perintah server: override env, build repo di samping CLI, atau binary. */
export function daemonCommandLine(env: Record<string, string | undefined>): string[] {
	const override = env.MUSANG_SERVER_CMD?.trim();
	if (override) return override.split(/\s+/);
	const buildDir = join(import.meta.dir, '..', '..', 'server', 'build');
	if (existsSync(join(buildDir, 'index.js'))) return ['bun', buildDir];
	return ['musang-server'];
}

async function health(env: Record<string, string | undefined>, deps: DaemonDeps): Promise<boolean> {
	const fetchFn = deps.fetchFn ?? fetch;
	try {
		const response = await fetchFn(`http://127.0.0.1:${daemonPort(env)}/healthz`, {
			signal: AbortSignal.timeout(3000)
		});
		if (!response.ok) return false;
		const body = (await response.json().catch(() => ({}))) as { ok?: unknown };
		return body.ok === true;
	} catch {
		return false;
	}
}

interface DaemonState {
	record: PidRecord | null;
	managedRunning: boolean;
	healthz: boolean;
}

async function state(
	env: Record<string, string | undefined>,
	paths: DaemonPaths,
	deps: DaemonDeps
): Promise<DaemonState> {
	const record = readPid(paths);
	const isAlive = deps.aliveFn ?? alive;
	const managedRunning =
		record !== null && isAlive(record.pid) && (deps.looksLikeFn ?? looksLikeDaemon)(record);
	return { record, managedRunning, healthz: await health(env, deps) };
}

async function stopManaged(
	env: Record<string, string | undefined>,
	paths: DaemonPaths,
	io: { out: (text: string) => void },
	deps: DaemonDeps
): Promise<number> {
	const current = await state(env, paths, deps);
	if (!current.record) {
		if (current.healthz) {
			io.out(
				`Daemon menjawab healthz di 127.0.0.1:${daemonPort(env)} tetapi tidak dikelola CLI ini ` +
					'(tanpa pidfile; mungkin Docker/systemd). Hentikan lewat pengelola proses itu.'
			);
			return 1;
		}
		io.out('Daemon memang tidak berjalan.');
		return 0;
	}
	const isAlive = deps.aliveFn ?? alive;
	if (!isAlive(current.record.pid)) {
		rmSync(paths.pidFile, { force: true });
		io.out('Daemon tidak berjalan (pidfile basi dibersihkan).');
		return 0;
	}
	const looksLike = deps.looksLikeFn ?? looksLikeDaemon;
	if (!looksLike(current.record)) {
		throw new DaemonError(
			`Pid ${current.record.pid} di pidfile bukan proses daemon Musang (pid mungkin dipakai ulang); ` +
				`menolak membunuhnya. Periksa ${paths.pidFile}.`
		);
	}
	const kill =
		deps.killFn ?? ((pid: number, signal: string) => process.kill(pid, signal as 'SIGTERM'));
	const sleep = deps.sleepFn ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
	kill(current.record.pid, 'SIGTERM');
	for (let i = 0; i < 50 && isAlive(current.record.pid); i++) await sleep(100);
	if (isAlive(current.record.pid)) {
		// Periksa ulang identitas sebelum SIGKILL: pid bisa mati lalu
		// dipakai ulang proses lain selama menunggu SIGTERM.
		if (!looksLike(current.record)) {
			io.out(
				`Pid ${current.record.pid} berubah identitas setelah SIGTERM; menolak SIGKILL, pidfile dipertahankan.`
			);
			return 1;
		}
		kill(current.record.pid, 'SIGKILL');
		for (let i = 0; i < 20 && isAlive(current.record.pid); i++) await sleep(100);
	}
	if (isAlive(current.record.pid)) {
		io.out(`Daemon (pid ${current.record.pid}) belum berhenti; pidfile dipertahankan.`);
		return 1;
	}
	rmSync(paths.pidFile, { force: true });
	io.out('Daemon dihentikan.');
	return 0;
}

async function startManaged(
	env: Record<string, string | undefined>,
	paths: DaemonPaths,
	io: { out: (text: string) => void },
	deps: DaemonDeps
): Promise<number> {
	const current = await state(env, paths, deps);
	if (current.managedRunning && current.record) {
		io.out(
			`Daemon sudah berjalan (pid ${current.record.pid}, port ${daemonPort(env)}, ` +
				`healthz ${current.healthz ? 'ok' : 'tidak menjawab'}).`
		);
		return current.healthz ? 0 : 1;
	}
	if (current.healthz) {
		io.out(
			`Daemon sudah menjawab healthz di 127.0.0.1:${daemonPort(env)} tetapi tidak dikelola CLI ini ` +
				'(mungkin Docker/systemd); tidak menjalankan duplikat.'
		);
		return 0;
	}
	if (current.record) rmSync(paths.pidFile, { force: true });
	mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
	if (!existsSync(paths.logFile)) writeFileSync(paths.logFile, '', { mode: 0o600 });
	// Log bisa memuat email dan path lokal; rapikan file lama juga.
	// Direktori yang sudah ada tidak diubah modenya (bisa direktori bersama).
	try {
		chmodSync(paths.logFile, 0o600);
	} catch {
		// Platform tanpa mode POSIX (Windows): abaikan.
	}
	const command = daemonCommandLine(env);
	let pid: number;
	try {
		pid = (deps.spawnFn ?? defaultSpawn)(command, env, paths.logFile);
	} catch {
		throw new DaemonError(
			'Gagal menjalankan server Musang. Dari repo: bun run build lalu musang start, ' +
				'atau set MUSANG_SERVER_CMD, mis. "bun /path/repo/apps/server/build".'
		);
	}
	const record: PidRecord = {
		pid,
		startedAt: new Date().toISOString(),
		command: command.join(' '),
		...(procStartTicks(pid) ? { procStart: procStartTicks(pid) as string } : {})
	};
	writeFileSync(paths.pidFile, JSON.stringify(record), { mode: 0o600 });
	try {
		chmodSync(paths.pidFile, 0o600);
	} catch {
		// Platform tanpa mode POSIX (Windows): abaikan.
	}
	const sleep = deps.sleepFn ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
	const isAlive = deps.aliveFn ?? alive;
	for (let i = 0; i < 30; i++) {
		if (await health(env, deps)) {
			io.out(
				`Daemon berjalan di http://127.0.0.1:${daemonPort(env)} (pid ${pid}). ` +
					'Status akun: musang status; status proses: musang daemon status.'
			);
			return 0;
		}
		if (!isAlive(pid)) break;
		await sleep(200);
	}
	io.out(
		`Daemon start (pid ${pid}) tetapi healthz belum menjawab${isAlive(pid) ? '' : ' dan prosesnya mati'}. ` +
			`Periksa log: musang logs (${paths.logFile}).`
	);
	return 1;
}

export async function daemonCommand(
	sub: string,
	env: Record<string, string | undefined>,
	io: { out: (text: string) => void; json: boolean },
	deps: DaemonDeps = {},
	rest: string[] = []
): Promise<number> {
	const paths = daemonPaths(env);
	if (sub === 'status') {
		const current = await state(env, paths, deps);
		const running = current.managedRunning || current.healthz;
		const payload = {
			running,
			managed: current.managedRunning,
			pid: current.managedRunning && current.record ? current.record.pid : null,
			port: daemonPort(env),
			healthz: current.healthz,
			startedAt: current.managedRunning && current.record ? current.record.startedAt : null,
			logFile: paths.logFile
		};
		io.out(
			io.json
				? JSON.stringify(payload, null, 2)
				: running
					? `Daemon berjalan di 127.0.0.1:${payload.port}${payload.pid ? ` (pid ${payload.pid}, dikelola CLI)` : ' (tidak dikelola CLI; mungkin Docker/systemd)'}, healthz ${current.healthz ? 'ok' : 'tidak menjawab'}.`
					: `Daemon tidak berjalan. Start dengan: musang start (log: ${paths.logFile}).`
		);
		return running && current.healthz ? 0 : 1;
	}
	if (sub === 'logs') {
		if (!existsSync(paths.logFile)) {
			io.out('Belum ada log daemon. Start dulu: musang start.');
			return 1;
		}
		const requested = Number(rest[0] ?? '100');
		const count = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 1000) : 100;
		// Baca ekor saja (log tidak dirotasi, bisa sangat besar) dan buang
		// escape terminal: isi log bisa dipengaruhi masukan tak tepercaya.
		const fd = openSync(paths.logFile, 'r');
		try {
			const size = fstatSync(fd).size;
			const tailBytes = Math.min(size, 256 * 1024);
			const buffer = Buffer.alloc(tailBytes);
			readSync(fd, buffer, 0, tailBytes, size - tailBytes);
			const raw = buffer.toString('utf8');
			let text = '';
			for (let i = 0; i < raw.length; i++) {
				const code = raw.charCodeAt(i);
				if (code === 27 && raw[i + 1] === '[') {
					// Lewati urutan escape CSI sampai byte final @-~.
					i += 2;
					while (i < raw.length && !(raw.charCodeAt(i) >= 64 && raw.charCodeAt(i) <= 126)) i++;
					continue;
				}
				if (code === 10 || code === 9 || (code >= 32 && code !== 127)) text += raw[i];
			}
			const lines = text.trimEnd().split('\n');
			io.out(lines.slice(-count).join('\n'));
		} finally {
			closeSync(fd);
		}
		return 0;
	}
	if (sub === 'stop') return stopManaged(env, paths, io, deps);
	if (sub === 'start') return startManaged(env, paths, io, deps);
	if (sub === 'restart') {
		const stopped = await stopManaged(env, paths, io, deps);
		if (stopped !== 0) return stopped;
		return startManaged(env, paths, io, deps);
	}
	throw new DaemonError(
		'Penggunaan: musang daemon <start|stop|restart|status|logs> ' +
			'(musang start|stop|restart|logs adalah jalan pintasnya; musang status tetap status akun).'
	);
}
