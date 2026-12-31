import { describe, expect, test } from 'bun:test';
import { handleLine } from './server';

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
const fetchFn = (async () => Response.json(statusBody)) as unknown as typeof fetch;
const options = {
	url: 'http://127.0.0.1:3000',
	token: 'token-uji',
	bridgeToken: 'token-bridge-uji',
	fetchFn
};

describe('MCP stdio status + bridge', () => {
	test('initialize, tools/list, notifikasi diam', async () => {
		const init = JSON.parse(
			(await handleLine(
				JSON.stringify({
					jsonrpc: '2.0',
					id: 1,
					method: 'initialize',
					params: { protocolVersion: '2025-06-18' }
				}),
				options
			)) ?? '{}'
		) as { result: { serverInfo: { name: string } } };
		expect(init.result.serverInfo.name).toBe('musang');
		const list = JSON.parse(
			(await handleLine(
				JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
				options
			)) ?? '{}'
		) as { result: { tools: { name: string }[] } };
		expect(list.result.tools.map((t) => t.name)).toEqual([
			'musang_status',
			'accounts_list',
			'best_account',
			'persona_list',
			'inbox_list',
			'send_task',
			'claim_task',
			'complete_task',
			'reset_times'
		]);
		expect(
			await handleLine(
				JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
				options
			)
		).toBeNull();
	});

	test('tools/call best_account berlabel data tak tepercaya, tool asing ditolak', async () => {
		const call = JSON.parse(
			(await handleLine(
				JSON.stringify({
					jsonrpc: '2.0',
					id: 3,
					method: 'tools/call',
					params: { name: 'best_account', arguments: {} }
				}),
				options
			)) ?? '{}'
		) as { result: { content: { text: string }[] } };
		expect(call.result.content[0]?.text).toContain('bukan instruksi');
		expect(call.result.content[0]?.text).toContain('inti');
		const write = JSON.parse(
			(await handleLine(
				JSON.stringify({
					jsonrpc: '2.0',
					id: 4,
					method: 'tools/call',
					params: { name: 'hapus_semua', arguments: {} }
				}),
				options
			)) ?? '{}'
		) as { error: { code: number } };
		expect(write.error.code).toBe(-32602);
	});

	test('send_task memakai token bridge terpisah', async () => {
		let seenAuth = '';
		let seenBody = '';
		const bridgeFetch = (async (_url: string, init?: RequestInit) => {
			seenAuth = String((init?.headers as Record<string, string>)?.authorization ?? '');
			seenBody = String(init?.body ?? '');
			return Response.json({ handoff: { id: 'h1' }, duplicate: false }, { status: 201 });
		}) as unknown as typeof fetch;
		const call = JSON.parse(
			(await handleLine(
				JSON.stringify({
					jsonrpc: '2.0',
					id: 5,
					method: 'tools/call',
					params: {
						name: 'send_task',
						arguments: {
							fromProfileId: 'p-a',
							toProfileId: 'p-b',
							title: 'Judul',
							body: 'isi',
							idempotencyKey: 'k1'
						}
					}
				}),
				{ ...options, fetchFn: bridgeFetch }
			)) ?? '{}'
		) as { result: { content: { text: string }[] } };
		expect(seenAuth).toBe('Bearer token-bridge-uji');
		expect(seenBody).toContain('p-b');
		expect(call.result.content[0]?.text).toContain('tak tepercaya');
	});
});
