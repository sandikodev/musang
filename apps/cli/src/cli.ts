import type { SurfaceStatus } from '@musang/core/surface';
import { DaemonError, fetchHealth, fetchStatus } from './client';

export interface CliArgs {
	command: string;
	json: boolean;
	url: string;
}

const COMMANDS = [
	'status',
	'accounts',
	'best',
	'health',
	'start',
	'stop',
	'restart',
	'logs',
	'gateway',
	'mcp',
	'help'
] as const;

export function parseArgs(argv: string[], env: Record<string, string | undefined>): CliArgs {
	let command = 'help';
	let json = false;
	let url = env.MUSANG_URL ?? 'http://127.0.0.1:3000';
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i] ?? '';
		if (arg === '--json') json = true;
		else if (arg === '--url') {
			const value = argv[++i];
			if (!value) throw new DaemonError('--url butuh nilai, mis. --url https://musang.contoh.id');
			url = value;
		} else if (arg.startsWith('--url=')) url = arg.slice('--url='.length);
		else if (arg === '--help' || arg === '-h') command = 'help';
		else if (arg.startsWith('-')) throw new DaemonError(`Opsi tidak dikenal: ${arg}`);
		else if (command === 'help') command = arg;
		else throw new DaemonError(`Argumen berlebih: ${arg}`);
	}
	if (!(COMMANDS as readonly string[]).includes(command)) {
		throw new DaemonError(`Perintah tidak dikenal: ${command}. Jalankan musang help.`);
	}
	return { command, json, url };
}

export const HELP = `Musang Online CLI (read-only)

Penggunaan: musang <perintah> [--json] [--url <url-daemon>]

Perintah:
  status    Ringkasan akun, kuota, dan akun paling siap
  accounts  Daftar akun beserta sisa kuota dan reset
  best      Rekomendasi akun paling siap dipakai
  health    Cek daemon hidup (tanpa token)
  help      Bantuan ini

Lingkungan:
  MUSANG_URL    URL daemon (bawaan http://127.0.0.1:3000)
  MUSANG_TOKEN  Token permukaan, sama dengan MUSANG_SURFACE_TOKEN server.
                Sengaja hanya dari env, bukan argumen, agar tidak bocor
                lewat daftar proses atau riwayat shell.

Daemon dikelola proses manager (Docker/systemd), bukan CLI ini:
start/stop/restart/logs dan gateway menyusul bersama tahapnya (ADR 0008).
MCP server: bun run mcp:serve dari repo, atau apps/mcp.`;

function accountLine(account: SurfaceStatus['accounts'][number]): string {
	const sisa =
		account.remainingPercent === null ? 'belum ada data' : `sisa ${account.remainingPercent}%`;
	const reset = account.resetAt ? `, reset ${account.resetAt}` : '';
	return `- ${account.label} (${account.plan ?? 'tanpa paket'}): ${sisa}, ${account.quotaState}${reset}`;
}

export interface CliIo {
	out: (text: string) => void;
	err: (text: string) => void;
	env: Record<string, string | undefined>;
	fetchFn?: typeof fetch | undefined;
}

export async function run(argv: string[], io: CliIo): Promise<number> {
	try {
		const args = parseArgs(argv, io.env);
		const options = { url: args.url, token: io.env.MUSANG_TOKEN, fetchFn: io.fetchFn };
		if (args.command === 'help') {
			io.out(HELP);
			return 0;
		}
		if (['start', 'stop', 'restart', 'logs', 'gateway', 'mcp'].includes(args.command)) {
			io.err(
				`musang ${args.command} belum tersedia di CLI read-only ini. Daemon dikelola Docker/systemd; MCP dijalankan lewat apps/mcp. Lihat musang help.`
			);
			return 2;
		}
		if (args.command === 'health') {
			const ok = await fetchHealth(options);
			io.out(args.json ? JSON.stringify({ ok }) : ok ? 'Daemon sehat.' : 'Daemon tidak sehat.');
			return ok ? 0 : 1;
		}
		const status = await fetchStatus(options);
		if (args.json) {
			io.out(JSON.stringify(status, null, 2));
			return 0;
		}
		if (args.command === 'accounts') {
			io.out(status.accounts.map(accountLine).join('\n') || 'Belum ada akun terdaftar.');
		} else if (args.command === 'best') {
			io.out(
				status.bestAccount
					? `Paling siap: ${status.bestAccount.label} (sisa ${status.bestAccount.remainingPercent}%${status.bestAccount.resetAt ? `, reset ${status.bestAccount.resetAt}` : ''})`
					: 'Belum ada akun dengan data segar yang siap direkomendasikan.'
			);
		} else {
			const { counts } = status;
			io.out(
				[
					`Akun: ${counts.total} total, ${counts.withData} ada data, ${counts.stale} basi, ${counts.critical} kritis.`,
					status.bestAccount
						? `Paling siap: ${status.bestAccount.label} (sisa ${status.bestAccount.remainingPercent}%).`
						: 'Belum ada rekomendasi akun.',
					...status.accounts.map(accountLine)
				].join('\n')
			);
		}
		return 0;
	} catch (error) {
		io.err(error instanceof Error ? error.message : 'Kesalahan tidak dikenal.');
		return 1;
	}
}
