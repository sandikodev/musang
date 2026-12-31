import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gatewayCommand } from './gateway';

function setup() {
	const dir = mkdtempSync(join(tmpdir(), 'musang-gateway-'));
	const out: string[] = [];
	return { dir, out, io: { out: (t: string) => out.push(t), json: false } };
}

const healthy = (async () =>
	Response.json({ ok: true, configured: true })) as unknown as typeof fetch;
const unhealthy = (async () => {
	throw new Error('refused');
}) as unknown as typeof fetch;

describe('musang gateway', () => {
	test('status tidak berjalan jujur, logs kosong jujur', async () => {
		const { dir, out, io } = setup();
		const env = { MUSANG_DATA_DIR: dir };
		expect(await gatewayCommand('status', env, io, { fetchFn: unhealthy })).toBe(1);
		expect(out.join('\n')).toContain('tidak berjalan');
		expect(await gatewayCommand('logs', env, io, { fetchFn: unhealthy })).toBe(1);
	});

	test('start menulis pidfile, status sehat, stop membersihkan', async () => {
		const { dir, out, io } = setup();
		const env = { MUSANG_DATA_DIR: dir, MUSANG_GATEWAY_CMD: 'musang-gateway' };
		let killed = 0;
		const deps = {
			fetchFn: healthy,
			spawnFn: () => process.pid,
			killFn: (pid: number) => {
				killed = pid;
			},
			sleepFn: async () => {}
		};
		expect(await gatewayCommand('start', env, io, deps)).toBe(0);
		expect(readFileSync(join(dir, 'gateway.pid.json'), 'utf8')).toContain(String(process.pid));
		expect(await gatewayCommand('status', env, io, deps)).toBe(0);
		expect(out.join('\n')).toContain('Gateway berjalan');
		// Pid proses test sendiri bukan gateway di /proc; ganti pidfile ke pid
		// yang cmdline-nya tidak terbaca agar stop teruji tanpa membunuh apa pun.
		writeFileSync(
			join(dir, 'gateway.pid.json'),
			JSON.stringify({ pid: 999999, startedAt: 'x', command: 'musang-gateway' })
		);
		expect(await gatewayCommand('stop', env, io, deps)).toBe(0);
		expect(killed).toBe(0);
	});
});
