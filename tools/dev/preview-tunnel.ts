import { Database } from 'bun:sqlite';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { parseEnvText, writeEnvFile } from '../../apps/server/src/lib/server/application/env-file';

/**
 * Preview satu perintah lewat Cloudflare Tunnel.
 *
 *   bun run server:preview-tunnel
 *   bun run server:preview-tunnel -- --ekspor <path>/ekspor-space-v1.json
 *   bun run server:preview-tunnel -- --hostname musang.contoh.id   (tunnel bernama)
 *   bun run server:preview-tunnel -- --tanpa-tunnel                (lokal saja)
 *
 * Memakai .env.preview + data/preview.db yang terpisah dari dev/produksi.
 * Secret tidak pernah dicetak, kecuali SETUP_TOKEN bila pengguna secara
 * eksplisit meminta --tampilkan-token-setup di terminalnya sendiri.
 */

export interface PreviewOptions {
	port: number;
	envFile: string;
	ekspor?: string | undefined;
	hostname?: string | undefined;
	tunnelName?: string | undefined;
	tanpaTunnel: boolean;
	tampilkanTokenSetup: boolean;
	bantuan: boolean;
}

export const DEFAULT_PORT = 4173;
export const DEFAULT_ENV_FILE = '.env.preview';

const HOSTNAME_REGEX = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function isValidHostname(value: string): boolean {
	return HOSTNAME_REGEX.test(value);
}

/** Ambil URL Quick Tunnel dari output cloudflared, bila sudah muncul. */
export function parseTryCloudflareUrl(text: string): string | null {
	for (const match of text.matchAll(/https:\/\/([a-z0-9-]+)\.trycloudflare\.com/gi)) {
		const subdomain = (match[1] ?? '').toLowerCase();
		// api.trycloudflare.com muncul di pesan error cloudflared, bukan URL tunnel.
		if (subdomain === 'api' || subdomain === 'www') continue;
		return `https://${subdomain}.trycloudflare.com`;
	}
	return null;
}

/**
 * File env preview tidak boleh menimpa .env produksi/dev. Hanya file yang
 * namanya mengandung ".preview" yang diterima.
 */
export function assertPreviewEnvFile(path: string): void {
	const name = basename(path);
	if (name === '.env' || !name.includes('.preview')) {
		throw new Error(
			`File env preview harus terpisah dari .env (mis. ${DEFAULT_ENV_FILE}), bukan: ${path}`
		);
	}
}

export function parsePreviewArgs(args: string[]): PreviewOptions {
	const options: PreviewOptions = {
		port: DEFAULT_PORT,
		envFile: DEFAULT_ENV_FILE,
		tanpaTunnel: false,
		tampilkanTokenSetup: false,
		bantuan: false
	};
	const nilai = (flag: string, index: number): string => {
		const value = args[index + 1];
		if (!value || value.startsWith('--')) throw new Error(`Flag ${flag} butuh nilai.`);
		return value;
	};
	for (let i = 0; i < args.length; i++) {
		const arg = args[i] as string;
		switch (arg) {
			case '--help':
			case '-h':
				options.bantuan = true;
				break;
			case '--tanpa-tunnel':
				options.tanpaTunnel = true;
				break;
			case '--tampilkan-token-setup':
				options.tampilkanTokenSetup = true;
				break;
			case '--port': {
				const raw = nilai(arg, i++);
				const port = Number(raw);
				if (!Number.isInteger(port) || port < 1024 || port > 65535) {
					throw new Error(`Port tidak valid: ${raw} (pakai 1024-65535).`);
				}
				options.port = port;
				break;
			}
			case '--env-file':
				options.envFile = nilai(arg, i++);
				break;
			case '--ekspor':
				options.ekspor = nilai(arg, i++);
				break;
			case '--hostname': {
				const hostname = nilai(arg, i++).toLowerCase();
				if (!isValidHostname(hostname)) {
					throw new Error(
						`Hostname tidak valid: ${hostname}. Tulis tanpa https://, path, atau port, mis. musang.contoh.id`
					);
				}
				options.hostname = hostname;
				break;
			}
			case '--tunnel-name': {
				const name = nilai(arg, i++);
				if (!/^[A-Za-z0-9._-]+$/.test(name)) {
					throw new Error(`Nama tunnel tidak valid: ${name}`);
				}
				options.tunnelName = name;
				break;
			}
			default:
				if (!arg.startsWith('--') && !options.ekspor) {
					options.ekspor = arg;
				} else {
					throw new Error(`Argumen tidak dikenal: ${arg}. Lihat --help.`);
				}
		}
	}
	assertPreviewEnvFile(options.envFile);
	if (options.hostname && options.tanpaTunnel) {
		throw new Error('--hostname tidak bisa digabung dengan --tanpa-tunnel.');
	}
	return options;
}

/** Perbarui nilai tertentu di file env, mempertahankan baris/komentar lain. */
export function updateEnvValues(path: string, values: Record<string, string>): void {
	const lines = existsSync(path) ? readFileSync(path, 'utf8').split('\n') : [];
	const remaining = new Map(Object.entries(values));
	const out = lines.map((line) => {
		const match = line.match(/^\s*([A-Z][A-Z0-9_]*)=/);
		const key = match?.[1];
		if (key && remaining.has(key)) {
			const value = remaining.get(key) as string;
			remaining.delete(key);
			return `${key}=${value}`;
		}
		return line;
	});
	for (const [key, value] of remaining) out.push(`${key}=${value}`);
	writeFileSync(path, `${out.join('\n').trimEnd()}\n`, { mode: 0o600 });
	chmodSync(path, 0o600);
}

const BANTUAN = `Preview Musang Online lewat Cloudflare Tunnel.

Pakai:
  bun run server:preview-tunnel
  bun run server:preview-tunnel -- --ekspor <path>/ekspor-space-v1.json
  bun run server:preview-tunnel -- --hostname musang.contoh.id
  bun run server:preview-tunnel -- --tanpa-tunnel

Pilihan:
  --port <angka>            Port lokal aplikasi (bawaan ${DEFAULT_PORT})
  --ekspor <path>           File ekspor 24 akun untuk diimpor (idempoten)
  --hostname <domain>       Tunnel bernama dengan domain sendiri; butuh
                            env CLOUDFLARED_TUNNEL_TOKEN atau --tunnel-name
  --tunnel-name <nama>      Nama tunnel lokal yang sudah dikonfigurasi
  --tanpa-tunnel            Jalankan aplikasi lokal saja, tanpa tunnel
  --tampilkan-token-setup   Tampilkan SETUP_TOKEN sekali di terminal ini
  --env-file <path>         File env preview (bawaan ${DEFAULT_ENV_FILE})

Tanpa --hostname, dipakai Quick Tunnel: URL trycloudflare berubah tiap
restart dan hanya untuk preview, bukan produksi. Ctrl+C berhenti bersih.`;

function instruksiPasangCloudflared(): string {
	return [
		'cloudflared belum terpasang. Pasang dulu, lalu jalankan perintah ini lagi:',
		'  macOS:   brew install cloudflared',
		'  Windows: winget install --id Cloudflare.cloudflared',
		'  Linux:   unduh paket resmi dari',
		'           https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/',
		'Atau jalankan tanpa tunnel: bun run server:preview-tunnel -- --tanpa-tunnel'
	].join('\n');
}

type Subprocess = ReturnType<typeof Bun.spawn>;

async function jalankanPerintah(
	cmd: string[],
	env: Record<string, string>,
	label: string
): Promise<void> {
	const proc = Bun.spawn(cmd, { env, stdout: 'inherit', stderr: 'inherit' });
	const code = await proc.exited;
	if (code !== 0) throw new Error(`${label} gagal (kode keluar ${code}).`);
}

async function tungguSehat(port: number, proc: Subprocess, timeoutMs = 30_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (proc.exitCode !== null) {
			throw new Error('Aplikasi berhenti sebelum siap. Periksa pesan di atas.');
		}
		try {
			const response = await fetch(`http://127.0.0.1:${port}/healthz`);
			if (response.ok) return;
		} catch {
			// Server belum menerima koneksi; coba lagi.
		}
		await Bun.sleep(300);
	}
	throw new Error(`Aplikasi tidak sehat dalam ${Math.round(timeoutMs / 1000)} detik.`);
}

async function hentikan(proc: Subprocess | null): Promise<void> {
	if (!proc || proc.exitCode !== null) return;
	proc.kill('SIGTERM');
	const selesai = await Promise.race([
		proc.exited.then(() => true),
		Bun.sleep(5_000).then(() => false)
	]);
	if (!selesai && proc.exitCode === null) {
		proc.kill('SIGKILL');
		await proc.exited;
	}
}

function hitungPengguna(databasePath: string): number {
	try {
		const sqlite = new Database(databasePath, { readonly: true });
		try {
			const row = sqlite.query('SELECT COUNT(*) AS total FROM "user"').get() as {
				total: number;
			} | null;
			return row?.total ?? 0;
		} finally {
			sqlite.close();
		}
	} catch {
		return 0;
	}
}

function cariEkspor(options: PreviewOptions, cwd: string): string | null {
	const kandidat = options.ekspor
		? [options.ekspor]
		: [
				join(cwd, 'ekspor-space-v1.json'),
				join(cwd, '..', 'goals', 'pantau-akun-muse', 'hidden_files', 'ekspor-space-v1.json')
			];
	for (const path of kandidat) {
		const resolved = isAbsolute(path) ? path : resolve(cwd, path);
		if (existsSync(resolved)) return resolved;
		if (options.ekspor) {
			throw new Error(`File ekspor tidak ditemukan: ${options.ekspor}`);
		}
	}
	return null;
}

async function main(): Promise<number> {
	let options: PreviewOptions;
	try {
		options = parsePreviewArgs(process.argv.slice(2));
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		return 1;
	}
	if (options.bantuan) {
		console.log(BANTUAN);
		return 0;
	}
	if (!process.versions.bun) {
		console.error('Script ini harus dijalankan dengan Bun: bun run server:preview-tunnel');
		return 1;
	}

	const cwd = process.cwd();
	const tunnelToken = process.env.CLOUDFLARED_TUNNEL_TOKEN || process.env.TUNNEL_TOKEN || '';
	if (!options.tanpaTunnel) {
		if (!Bun.which('cloudflared')) {
			console.error(instruksiPasangCloudflared());
			return 1;
		}
		if (options.hostname && !tunnelToken && !options.tunnelName) {
			console.error(
				[
					`Tunnel bernama untuk ${options.hostname} butuh salah satu:`,
					'  - env CLOUDFLARED_TUNNEL_TOKEN (token dari dashboard Cloudflare), atau',
					'  - --tunnel-name <nama> untuk tunnel lokal yang sudah dikonfigurasi.',
					'Lihat docs/README.md (preview tunnel). Token tidak disimpan ke repo.'
				].join('\n')
			);
			return 1;
		}
	}

	// 1. Env preview terpisah + secret acak (logika buat-secret yang sama).
	const envPath = isAbsolute(options.envFile) ? options.envFile : resolve(cwd, options.envFile);
	await writeEnvFile(envPath, {});
	const previewDbPath = join(cwd, 'data', 'preview.db');
	const existing = parseEnvText(readFileSync(envPath, 'utf8'));
	const databasePath =
		existing.get('DATABASE_PATH') && existing.get('DATABASE_PATH') !== '/data/app.db'
			? (existing.get('DATABASE_PATH') as string)
			: previewDbPath;
	const authUrlAwal = options.hostname
		? `https://${options.hostname}`
		: `http://127.0.0.1:${options.port}`;
	updateEnvValues(envPath, {
		DATABASE_PATH: databasePath,
		HOST: '127.0.0.1',
		PORT: String(options.port),
		DOMAIN: options.hostname ?? '127.0.0.1',
		BETTER_AUTH_URL: authUrlAwal
	});
	const previewEnv = Object.fromEntries(parseEnvText(readFileSync(envPath, 'utf8')));
	// Env proses anak: mulai dari env saat ini, lalu timpa dengan env preview
	// agar .env dev/produksi tidak pernah ikut terbaca.
	const childEnv: Record<string, string> = {
		...process.env,
		...previewEnv,
		HOST: '127.0.0.1',
		PORT: String(options.port),
		DATABASE_PATH: databasePath,
		NODE_ENV: 'production'
	};
	delete childEnv.CLOUDFLARED_TUNNEL_TOKEN;
	delete childEnv.TUNNEL_TOKEN;

	let app: Subprocess | null = null;
	let tunnel: Subprocess | null = null;
	let berhentiDiminta = false;
	const mintaBerhenti = () => {
		berhentiDiminta = true;
		void hentikan(tunnel).then(() => hentikan(app));
	};
	process.on('SIGINT', mintaBerhenti);
	process.on('SIGTERM', mintaBerhenti);

	const mulaiApp = async (authUrl: string): Promise<Subprocess> => {
		const proc = Bun.spawn(['bun', './apps/server/build'], {
			env: { ...childEnv, BETTER_AUTH_URL: authUrl },
			stdout: 'inherit',
			stderr: 'inherit'
		});
		await tungguSehat(options.port, proc);
		return proc;
	};

	try {
		// 2. Migrasi + impor ekspor (idempoten) ke database preview.
		console.log('Menyiapkan database preview…');
		await jalankanPerintah(['bun', 'apps/server/scripts/migrate.ts'], childEnv, 'Migrasi');
		const ekspor = cariEkspor(options, cwd);
		if (ekspor) {
			await jalankanPerintah(
				['bun', 'apps/server/scripts/import-space.ts', ekspor],
				childEnv,
				'Impor ekspor akun'
			);
		} else {
			console.log(
				'File ekspor tidak ditemukan; database preview mulai kosong. ' +
					'Tambah akun nanti dari /admin dengan menempel daftar email, atau ' +
					'jalankan ulang dengan --ekspor <path>/ekspor-space-v1.json.'
			);
		}

		// 3. Build, lalu jalankan aplikasi di 127.0.0.1.
		console.log('Membangun aplikasi…');
		await jalankanPerintah(['bun', 'run', 'build'], childEnv, 'Build');
		app = await mulaiApp(authUrlAwal);
		console.log(`Aplikasi preview sehat di http://127.0.0.1:${options.port}`);

		let urlPublik = authUrlAwal;
		if (!options.tanpaTunnel) {
			// 4. Tunnel: Quick Tunnel, token, atau nama tunnel lokal.
			const tunnelEnv = { ...process.env };
			delete tunnelEnv.CLOUDFLARED_TUNNEL_TOKEN;
			let tunnelCmd: string[];
			if (options.hostname && tunnelToken) {
				tunnelEnv.TUNNEL_TOKEN = tunnelToken;
				tunnelCmd = ['cloudflared', 'tunnel', '--no-autoupdate', 'run'];
			} else if (options.hostname && options.tunnelName) {
				tunnelCmd = ['cloudflared', 'tunnel', '--no-autoupdate', 'run', options.tunnelName];
			} else {
				tunnelCmd = [
					'cloudflared',
					'tunnel',
					'--no-autoupdate',
					'--url',
					`http://127.0.0.1:${options.port}`
				];
			}
			console.log('Membuka Cloudflare Tunnel…');
			tunnel = Bun.spawn(tunnelCmd, {
				env: tunnelEnv,
				stdout: 'pipe',
				stderr: 'pipe'
			});

			const barisTerakhir: string[] = [];
			let urlQuick: string | null = null;
			let terhubung = false;
			const bacaStream = async (stream: ReadableStream<Uint8Array>) => {
				const decoder = new TextDecoder();
				let sisa = '';
				for await (const chunk of stream) {
					sisa += decoder.decode(chunk, { stream: true });
					const baris = sisa.split('\n');
					sisa = baris.pop() ?? '';
					for (const line of baris) {
						const bersih = line.trim();
						if (!bersih) continue;
						barisTerakhir.push(bersih);
						if (barisTerakhir.length > 8) barisTerakhir.shift();
						urlQuick ??= parseTryCloudflareUrl(bersih);
						if (/registered tunnel connection/i.test(bersih)) terhubung = true;
					}
				}
			};
			const membaca = Promise.all([
				bacaStream(tunnel.stdout as ReadableStream<Uint8Array>),
				bacaStream(tunnel.stderr as ReadableStream<Uint8Array>)
			]);

			const deadline = Date.now() + 60_000;
			while (Date.now() < deadline && !berhentiDiminta) {
				if (options.hostname ? terhubung : urlQuick) break;
				if (tunnel.exitCode !== null) break;
				await Bun.sleep(300);
			}
			const tunnelSiap = options.hostname ? terhubung : Boolean(urlQuick);
			if (!tunnelSiap && !berhentiDiminta) {
				await hentikan(tunnel);
				tunnel = null;
				await membaca.catch(() => undefined);
				console.error(
					[
						'Cloudflare Tunnel gagal dibuka.',
						'Kemungkinan penyebabnya: jaringan/proxy/VPN di mesin ini memblokir',
						'koneksi keluar cloudflared, atau Cloudflare sedang tidak terjangkau.',
						'Coba jaringan lain, matikan proxy/VPN, atau pakai tunnel bernama',
						'dengan domain sendiri. Aplikasi lokal tetap bisa dibuka dengan:',
						'  bun run server:preview-tunnel -- --tanpa-tunnel',
						...(barisTerakhir.length > 0
							? ['', 'Pesan terakhir cloudflared:', ...barisTerakhir.slice(-3)]
							: [])
					].join('\n')
				);
				return 1;
			}
			if (berhentiDiminta) return 0;

			if (urlQuick && !options.hostname) {
				// URL Quick Tunnel baru diketahui sekarang: samakan BETTER_AUTH_URL
				// persis dengan URL itu lalu restart aplikasi agar cookie/passkey benar.
				urlPublik = urlQuick;
				updateEnvValues(envPath, {
					DOMAIN: new URL(urlQuick).hostname,
					BETTER_AUTH_URL: urlQuick
				});
				await hentikan(app);
				app = await mulaiApp(urlQuick);
			}
		}

		const adaAdmin = hitungPengguna(databasePath) > 0;
		console.log(
			[
				'',
				`Preview siap: ${urlPublik}`,
				adaAdmin ? `Masuk lewat ${urlPublik}/login` : `Buat admin pertama di ${urlPublik}/setup`,
				...(adaAdmin
					? []
					: [
							options.tampilkanTokenSetup
								? `SETUP_TOKEN: ${previewEnv.SETUP_TOKEN ?? ''} (jangan dibagikan)`
								: `Token setup ada di ${basename(envPath)} baris SETUP_TOKEN ` +
									'(atau jalankan ulang dengan --tampilkan-token-setup).'
						]),
				options.hostname || options.tanpaTunnel
					? 'Tekan Ctrl+C untuk berhenti.'
					: 'Catatan: URL Quick Tunnel berubah tiap restart dan hanya untuk ' +
						'preview. Siapa pun yang punya URL bisa membuka halaman login. ' +
						'Tekan Ctrl+C untuk berhenti.'
			].join('\n')
		);

		// 5. Tunggu sampai Ctrl+C atau salah satu proses berhenti.
		const yangBerhenti = await Promise.race([
			app.exited.then(() => 'aplikasi' as const),
			...(tunnel ? [tunnel.exited.then(() => 'tunnel' as const)] : [])
		]);
		if (!berhentiDiminta) {
			console.error(
				yangBerhenti === 'tunnel'
					? 'Cloudflare Tunnel berhenti; aplikasi preview ikut dimatikan.'
					: 'Aplikasi preview berhenti; tunnel ikut dimatikan.'
			);
			return 1;
		}
		return 0;
	} catch (error) {
		if (berhentiDiminta) return 0;
		console.error(error instanceof Error ? error.message : String(error));
		return 1;
	} finally {
		process.off('SIGINT', mintaBerhenti);
		process.off('SIGTERM', mintaBerhenti);
		await hentikan(tunnel);
		await hentikan(app);
	}
}

if (import.meta.main) {
	process.exit(await main());
}
