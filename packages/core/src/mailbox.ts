import { DomainError } from './errors';

/**
 * Kontrak mailbox/handoff bridge (ADR 0005 + 0008): store-and-forward
 * antar-akun dengan lease, ack, dan idempotency. Isi pesan adalah data
 * tak tepercaya; kontrak ini hanya mengatur siklus hidup tugasnya.
 */
export type HandoffStatus =
	| 'submitted'
	| 'accepted'
	| 'working'
	| 'input_required'
	| 'completed'
	| 'failed'
	| 'cancelled'
	| 'expired';

export interface HandoffLease {
	/** Pemegang klaim saat ini (profileId penerima). */
	holderProfileId: string;
	/** Token lease sekali pakai; daemon menyimpan hash-nya saja. */
	leaseId: string;
	expiresAt: number;
}

export interface Handoff {
	id: string;
	fromProfileId: string;
	toProfileId: string;
	status: HandoffStatus;
	/** Kunci idempotency dari pengirim; pengiriman ulang tidak menggandakan tugas. */
	idempotencyKey: string;
	lease: HandoffLease | null;
	createdAt: number;
	updatedAt: number;
	/** Ack terakhir penerima (epoch ms), null bila belum diakui. */
	acknowledgedAt: number | null;
}

const TRANSITIONS: Record<HandoffStatus, readonly HandoffStatus[]> = {
	submitted: ['accepted', 'cancelled', 'expired'],
	accepted: ['working', 'cancelled', 'expired'],
	working: ['input_required', 'completed', 'failed', 'cancelled', 'expired'],
	input_required: ['working', 'cancelled', 'expired'],
	completed: [],
	failed: [],
	cancelled: [],
	expired: []
};

export function isTerminalHandoff(status: HandoffStatus): boolean {
	return TRANSITIONS[status].length === 0;
}

export function canTransitionHandoff(from: HandoffStatus, to: HandoffStatus): boolean {
	return TRANSITIONS[from].includes(to);
}

/** Transisi murni: mengembalikan handoff baru atau melempar DomainError. */
export function transitionHandoff(handoff: Handoff, to: HandoffStatus, now: number): Handoff {
	if (!canTransitionHandoff(handoff.status, to)) {
		throw new DomainError(
			'handoff-transition-invalid',
			`Transisi handoff ${handoff.status} -> ${to} tidak diizinkan.`
		);
	}
	return {
		...handoff,
		status: to,
		updatedAt: now,
		lease: isTerminalHandoff(to) ? null : handoff.lease
	};
}

/** Lease masih berlaku untuk pemegang dan token yang sama pada waktu `now`. */
export function leaseValid(
	lease: HandoffLease | null,
	holderProfileId: string,
	leaseId: string,
	now: number
): boolean {
	if (lease === null) return false;
	if (lease.holderProfileId !== holderProfileId || lease.leaseId !== leaseId) return false;
	return now < lease.expiresAt;
}
