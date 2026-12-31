import { describe, expect, test } from 'bun:test';
import { DomainError } from './errors';
import {
	canTransitionHandoff,
	type Handoff,
	isTerminalHandoff,
	leaseValid,
	transitionHandoff
} from './mailbox';
import { type PersonaCard, presenceState } from './persona';

const base: Handoff = {
	id: 'h1',
	fromProfileId: 'a',
	toProfileId: 'b',
	status: 'submitted',
	idempotencyKey: 'k1',
	lease: { holderProfileId: 'b', leaseId: 'lease-1', expiresAt: 2000 },
	createdAt: 1000,
	updatedAt: 1000,
	acknowledgedAt: null
};

describe('handoff lifecycle', () => {
	test('jalur bahagia submitted sampai completed melepas lease', () => {
		let handoff = transitionHandoff(base, 'accepted', 1100);
		handoff = transitionHandoff(handoff, 'working', 1200);
		handoff = transitionHandoff(handoff, 'completed', 1300);
		expect(handoff.status).toBe('completed');
		expect(handoff.lease).toBeNull();
		expect(handoff.updatedAt).toBe(1300);
		expect(isTerminalHandoff(handoff.status)).toBe(true);
	});

	test('transisi melompat dan dari status terminal ditolak', () => {
		expect(canTransitionHandoff('submitted', 'completed')).toBe(false);
		expect(() => transitionHandoff(base, 'working', 1100)).toThrow(DomainError);
		const done = { ...base, status: 'failed' as const };
		expect(() => transitionHandoff(done, 'working', 1100)).toThrow(DomainError);
	});

	test('lease hanya berlaku untuk pemegang, token, dan jendela yang benar', () => {
		expect(leaseValid(base.lease, 'b', 'lease-1', 1500)).toBe(true);
		expect(leaseValid(base.lease, 'a', 'lease-1', 1500)).toBe(false);
		expect(leaseValid(base.lease, 'b', 'lease-lain', 1500)).toBe(false);
		expect(leaseValid(base.lease, 'b', 'lease-1', 2000)).toBe(false);
		expect(leaseValid(null, 'b', 'lease-1', 1500)).toBe(false);
	});
});

describe('presence', () => {
	test('basi tidak pernah diklaim online', () => {
		const now = 10_000_000;
		expect(presenceState(null, now)).toBe('belum-pernah');
		expect(presenceState(now - 60_000, now)).toBe('online');
		expect(presenceState(now - 30 * 60_000, now)).toBe('baru-saja');
		expect(presenceState(now - 2 * 60 * 60_000, now)).toBe('basi');
	});

	test('kartu persona memuat identitas tanpa kredensial', () => {
		const card: PersonaCard = {
			profileId: 'b',
			name: 'Penjaga Malam',
			role: 'reviewer',
			skills: ['code-review'],
			soul: 'tenang dan teliti',
			memoryScope: 'project',
			capabilities: ['handoff:accept'],
			trust: 'sedang',
			status: 'siap',
			lastSeenAt: null
		};
		expect(card.name).toBe('Penjaga Malam');
		expect(presenceState(card.lastSeenAt, 1000)).toBe('belum-pernah');
	});
});
