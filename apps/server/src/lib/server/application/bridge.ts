import { DomainError } from '@musang/core/errors';
import type { HandoffStatus } from '@musang/core/mailbox';
import { canTransitionHandoff, isTerminalHandoff } from '@musang/core/mailbox';
import { sha256Hex, timingSafeEqualHex } from '@musang/core/pairing';
import type { PersonaCard, TrustLevel } from '@musang/core/persona';
import { presenceState } from '@musang/core/persona';
import type { ProfileStatus } from '@musang/core/quota';
import { and, desc, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import * as v from 'valibot';
import type { Db } from '../db';
import * as schema from '../schema';
import { audit } from './shared';

/**
 * Agent bridge (ADR 0008 tahap 2): persona registry + mailbox handoff
 * antar-profil. Isi pesan agen lain adalah data tak tepercaya: disimpan
 * dan ditampilkan apa adanya, tidak pernah dieksekusi dan tidak menaikkan
 * capability siapa pun. Otorisasi kirim mengikuti graf saling-pantau.
 */

export class BridgeError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

export const MAX_HANDOFF_BODY = 8000;
export const MAX_HANDOFF_TITLE = 200;
export const HANDOFF_RATE_PER_HOUR = 30;
export const DEFAULT_LEASE_MS = 15 * 60 * 1000;

const shortText = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
const stringList = v.pipe(
	v.array(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60))),
	v.maxLength(20)
);

export const PersonaInputSchema = v.object({
	name: shortText(80),
	role: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(80)), ''),
	skills: v.optional(stringList, []),
	soul: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(300))), null),
	memoryScope: v.optional(shortText(60), 'pribadi'),
	capabilities: v.optional(stringList, []),
	trust: v.optional(v.picklist(['rendah', 'sedang', 'tinggi']), 'sedang')
});

export const SendHandoffSchema = v.object({
	fromProfileId: shortText(100),
	toProfileId: shortText(100),
	kind: v.optional(v.picklist(['task', 'message', 'question']), 'task'),
	title: shortText(MAX_HANDOFF_TITLE),
	body: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_HANDOFF_BODY)),
	idempotencyKey: shortText(128)
});

export interface PersonaView extends PersonaCard {
	label: string;
	presence: ReturnType<typeof presenceState>;
	registered: boolean;
}

function parseList(raw: string): string[] {
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((item): item is string => typeof item === 'string')
			: [];
	} catch {
		return [];
	}
}

/** Semua persona; profil tanpa persona terdaftar tampil jujur sebagai label saja. */
export async function listPersonas(db: Db, now = Date.now()): Promise<PersonaView[]> {
	const profiles = await db.select().from(schema.monitoredProfiles);
	const rows = await db.select().from(schema.personas);
	const byProfile = new Map(rows.map((row) => [row.profileId, row]));
	return profiles
		.map((profile) => {
			const persona = byProfile.get(profile.id);
			const lastSeenAt = profile.lastSeenAt?.getTime() ?? null;
			return {
				profileId: profile.id,
				label: profile.label,
				name: persona?.name ?? profile.label,
				role: persona?.role ?? '',
				skills: persona ? parseList(persona.skillsJson) : [],
				soul: persona?.soul ?? null,
				memoryScope: persona?.memoryScope ?? 'pribadi',
				capabilities: persona ? parseList(persona.capabilitiesJson) : [],
				trust: (persona?.trust as TrustLevel) ?? 'sedang',
				status: profile.status as ProfileStatus,
				lastSeenAt,
				presence: presenceState(lastSeenAt, now),
				registered: Boolean(persona)
			};
		})
		.sort((a, b) => a.label.localeCompare(b.label));
}

export interface BridgeActor {
	id: string;
	role: string;
}

/** Persona diubah admin atau pemilik profil (claimed / akses member). */
export async function upsertPersona(
	db: Db,
	actor: BridgeActor,
	profileId: string,
	rawInput: unknown,
	now = Date.now()
): Promise<PersonaView> {
	const parsed = v.safeParse(PersonaInputSchema, rawInput);
	if (!parsed.success) throw new BridgeError(422, 'Data persona tidak sesuai skema.');
	const input = parsed.output;
	const profiles = await db
		.select()
		.from(schema.monitoredProfiles)
		.where(eq(schema.monitoredProfiles.id, profileId))
		.limit(1);
	const profile = profiles[0];
	if (!profile) throw new BridgeError(404, 'Profil tidak ditemukan.');
	if (actor.role !== 'admin' && profile.claimedUserId !== actor.id) {
		const access = await db
			.select()
			.from(schema.profileAccess)
			.where(
				and(
					eq(schema.profileAccess.userId, actor.id),
					eq(schema.profileAccess.profileId, profileId),
					eq(schema.profileAccess.role, 'member')
				)
			)
			.limit(1);
		if (!access[0]) {
			throw new BridgeError(403, 'Hanya admin atau pemilik profil yang bisa mengubah persona.');
		}
	}
	const actorRows =
		actor.id === 'bridge'
			? []
			: await db
					.select({ id: schema.user.id })
					.from(schema.user)
					.where(eq(schema.user.id, actor.id))
					.limit(1);
	const values = {
		profileId,
		name: input.name,
		role: input.role,
		skillsJson: JSON.stringify(input.skills),
		soul: input.soul,
		memoryScope: input.memoryScope,
		capabilitiesJson: JSON.stringify(input.capabilities),
		trust: input.trust,
		updatedByUserId: actorRows[0]?.id ?? null,
		createdAt: new Date(now),
		updatedAt: new Date(now)
	};
	await db
		.insert(schema.personas)
		.values(values)
		.onConflictDoUpdate({
			target: schema.personas.profileId,
			set: {
				name: values.name,
				role: values.role,
				skillsJson: values.skillsJson,
				soul: values.soul,
				memoryScope: values.memoryScope,
				capabilitiesJson: values.capabilitiesJson,
				trust: values.trust,
				updatedByUserId: values.updatedByUserId,
				updatedAt: values.updatedAt
			}
		});
	await audit(db, actorRows[0]?.id ?? null, 'persona.upsert', profileId, input.name);
	const personas = await listPersonas(db, now);
	const view = personas.find((item) => item.profileId === profileId);
	if (!view) throw new BridgeError(500, 'Persona gagal dibaca kembali.');
	return view;
}

/**
 * Nama persona awal dari label profil, tanpa email penuh: label yang
 * kebetulan berbentuk email dipotong di '@', label kosong jatuh ke
 * penanda akun dari id profil. Tidak ada peran/keahlian yang dikarang.
 */
export function personaNameFromLabel(label: string, profileId: string): string {
	// Buang karakter kontrol/escape terminal dari label: nama persona
	// tampil di CLI dan UI, label bisa datang dari impor tak tepercaya.
	const bersih = [...label]
		.map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch))
		.join('');
	const local = bersih.trim().split('@')[0]?.trim() ?? '';
	return (local || `akun-${profileId.slice(0, 8)}`).slice(0, 80);
}

export interface PersonaSeedResult {
	created: string[];
	existing: string[];
	total: number;
}

/**
 * Seed persona idempoten untuk semua profil yang belum punya persona:
 * nama dari label, peran kosong, keahlian/kemampuan kosong, soul null,
 * cakupan memori pribadi, trust sedang. Persona yang sudah ada tidak
 * pernah ditimpa; menjalankan ulang tidak mengubah apa pun.
 */
export async function seedPersonasFromLabels(db: Db, now = Date.now()): Promise<PersonaSeedResult> {
	const profiles = await db.select().from(schema.monitoredProfiles);
	const rows = await db
		.select({ profileId: schema.personas.profileId, name: schema.personas.name })
		.from(schema.personas);
	const registered = new Map(rows.map((row) => [row.profileId, row.name]));
	const created: string[] = [];
	const existing: string[] = [];
	for (const profile of profiles) {
		// Hasil memakai nama persona (tanpa email penuh), bukan label mentah:
		// label hasil impor bisa berbentuk email dan hasil ini dicetak
		// script CLI serta notice admin.
		const nama = personaNameFromLabel(profile.label, profile.id);
		const namaAda = registered.get(profile.id);
		if (namaAda !== undefined) {
			existing.push(namaAda);
			continue;
		}
		const inserted = await db
			.insert(schema.personas)
			.values({
				profileId: profile.id,
				name: nama,
				role: '',
				skillsJson: '[]',
				soul: null,
				memoryScope: 'pribadi',
				capabilitiesJson: '[]',
				trust: 'sedang',
				updatedByUserId: null,
				createdAt: new Date(now),
				updatedAt: new Date(now)
			})
			.onConflictDoNothing()
			.returning({ profileId: schema.personas.profileId });
		if (inserted[0]) created.push(nama);
		else existing.push(nama);
	}
	if (created.length > 0) {
		await audit(db, null, 'persona.seed', null, `${created.length} persona dari label`);
	}
	return { created, existing, total: profiles.length };
}

export interface HandoffView {
	id: string;
	fromProfileId: string;
	toProfileId: string;
	fromLabel: string;
	toLabel: string;
	kind: string;
	title: string;
	body: string;
	status: HandoffStatus;
	idempotencyKey: string;
	leaseExpiresAt: string | null;
	acknowledgedAt: string | null;
	result: string | null;
	createdAt: string;
	updatedAt: string;
	/** Penanda eksplisit untuk permukaan: isi dari agen lain, bukan instruksi. */
	untrusted: true;
}

type HandoffRow = typeof schema.handoffs.$inferSelect;

async function labelMap(db: Db): Promise<Map<string, string>> {
	const profiles = await db
		.select({ id: schema.monitoredProfiles.id, label: schema.monitoredProfiles.label })
		.from(schema.monitoredProfiles);
	return new Map(profiles.map((profile) => [profile.id, profile.label]));
}

function toView(row: HandoffRow, labels: Map<string, string>): HandoffView {
	return {
		id: row.id,
		fromProfileId: row.fromProfileId,
		toProfileId: row.toProfileId,
		fromLabel: labels.get(row.fromProfileId) ?? row.fromProfileId,
		toLabel: labels.get(row.toProfileId) ?? row.toProfileId,
		kind: row.kind,
		title: row.title,
		body: row.body,
		status: row.status as HandoffStatus,
		idempotencyKey: row.idempotencyKey,
		leaseExpiresAt: row.leaseExpiresAt?.toISOString() ?? null,
		acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
		result: row.result,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		untrusted: true
	};
}

async function getHandoffRow(db: Db, id: string): Promise<HandoffRow | null> {
	const rows = await db.select().from(schema.handoffs).where(eq(schema.handoffs.id, id)).limit(1);
	return rows[0] ?? null;
}

export async function sendHandoff(
	db: Db,
	rawInput: unknown,
	now = Date.now()
): Promise<{ handoff: HandoffView; duplicate: boolean }> {
	const parsed = v.safeParse(SendHandoffSchema, rawInput);
	if (!parsed.success) {
		throw new BridgeError(
			422,
			`Payload handoff tidak valid. Judul maks ${MAX_HANDOFF_TITLE} dan isi maks ${MAX_HANDOFF_BODY} karakter.`
		);
	}
	const input = parsed.output;
	if (input.fromProfileId === input.toProfileId) {
		throw new BridgeError(422, 'Pengirim dan penerima harus profil berbeda.');
	}
	const profiles = await db
		.select({ id: schema.monitoredProfiles.id })
		.from(schema.monitoredProfiles)
		.where(inArray(schema.monitoredProfiles.id, [input.fromProfileId, input.toProfileId]));
	if (profiles.length !== 2)
		throw new BridgeError(404, 'Profil pengirim/penerima tidak ditemukan.');
	const link = await db
		.select()
		.from(schema.watchLinks)
		.where(
			and(
				eq(schema.watchLinks.watcherProfileId, input.fromProfileId),
				eq(schema.watchLinks.watchedProfileId, input.toProfileId),
				eq(schema.watchLinks.enabled, true)
			)
		)
		.limit(1);
	if (!link[0]) {
		throw new BridgeError(403, 'Graf saling-pantau tidak mengizinkan kiriman ke profil ini.');
	}
	const recent = await db
		.select({ value: sql<number>`count(*)` })
		.from(schema.handoffs)
		.where(
			and(
				eq(schema.handoffs.fromProfileId, input.fromProfileId),
				gte(schema.handoffs.createdAt, new Date(now - 3_600_000))
			)
		);
	if ((recent[0]?.value ?? 0) >= HANDOFF_RATE_PER_HOUR) {
		throw new BridgeError(429, 'Batas kiriman bridge per jam tercapai.');
	}
	const id = crypto.randomUUID();
	const inserted = await db
		.insert(schema.handoffs)
		.values({
			id,
			fromProfileId: input.fromProfileId,
			toProfileId: input.toProfileId,
			kind: input.kind,
			title: input.title,
			body: input.body,
			status: 'submitted',
			idempotencyKey: input.idempotencyKey,
			createdAt: new Date(now),
			updatedAt: new Date(now)
		})
		.onConflictDoNothing()
		.returning({ id: schema.handoffs.id });
	const labels = await labelMap(db);
	if (!inserted[0]) {
		const existing = await db
			.select()
			.from(schema.handoffs)
			.where(
				and(
					eq(schema.handoffs.fromProfileId, input.fromProfileId),
					eq(schema.handoffs.idempotencyKey, input.idempotencyKey)
				)
			)
			.limit(1);
		const row = existing[0];
		if (!row) throw new BridgeError(409, 'Idempotency key bentrok.');
		if (
			row.toProfileId !== input.toProfileId ||
			row.title !== input.title ||
			row.body !== input.body
		) {
			throw new BridgeError(409, 'Idempotency key sudah dipakai payload berbeda.');
		}
		return { handoff: toView(row, labels), duplicate: true };
	}
	await audit(db, null, 'handoff.send', id, `${input.fromProfileId} -> ${input.toProfileId}`);
	const row = await getHandoffRow(db, id);
	if (!row) throw new BridgeError(500, 'Handoff gagal dibaca kembali.');
	return { handoff: toView(row, labels), duplicate: false };
}

export async function listInbox(db: Db, profileId: string, limit = 50): Promise<HandoffView[]> {
	const rows = await db
		.select()
		.from(schema.handoffs)
		.where(eq(schema.handoffs.toProfileId, profileId))
		.orderBy(desc(schema.handoffs.createdAt))
		.limit(Math.min(Math.max(limit, 1), 100));
	const labels = await labelMap(db);
	return rows.map((row) => toView(row, labels));
}

export async function listOutbox(db: Db, profileId: string, limit = 50): Promise<HandoffView[]> {
	const rows = await db
		.select()
		.from(schema.handoffs)
		.where(eq(schema.handoffs.fromProfileId, profileId))
		.orderBy(desc(schema.handoffs.createdAt))
		.limit(Math.min(Math.max(limit, 1), 100));
	const labels = await labelMap(db);
	return rows.map((row) => toView(row, labels));
}

/**
 * Klaim atomik penerima: satu UPDATE bersyarat memutuskan pemenang race.
 * Lease token mentah hanya dikembalikan sekali; DB menyimpan hash-nya.
 * Klaim ulang hanya bila lease lama kedaluwarsa dan status belum terminal.
 */
export async function claimHandoff(
	db: Db,
	handoffId: string,
	profileId: string,
	now = Date.now(),
	leaseMs = DEFAULT_LEASE_MS
): Promise<{ handoff: HandoffView; leaseToken: string }> {
	const leaseToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', '');
	const leaseTokenHash = await sha256Hex(leaseToken);
	const updated = await db
		.update(schema.handoffs)
		.set({
			status: 'accepted',
			leaseHolderProfileId: profileId,
			leaseTokenHash,
			leaseExpiresAt: new Date(now + leaseMs),
			acknowledgedAt: new Date(now),
			updatedAt: new Date(now)
		})
		.where(
			and(
				eq(schema.handoffs.id, handoffId),
				eq(schema.handoffs.toProfileId, profileId),
				inArray(schema.handoffs.status, ['submitted', 'accepted', 'working', 'input_required']),
				or(
					isNull(schema.handoffs.leaseExpiresAt),
					lt(schema.handoffs.leaseExpiresAt, new Date(now))
				)
			)
		)
		.returning();
	const row = updated[0];
	if (!row) {
		const existing = await getHandoffRow(db, handoffId);
		if (!existing) throw new BridgeError(404, 'Handoff tidak ditemukan.');
		if (existing.toProfileId !== profileId) {
			throw new BridgeError(403, 'Hanya penerima yang bisa mengklaim handoff ini.');
		}
		throw new BridgeError(409, 'Handoff sudah diklaim atau statusnya tidak bisa diklaim.');
	}
	await audit(db, null, 'handoff.claim', handoffId, profileId);
	return { handoff: toView(row, await labelMap(db)), leaseToken };
}

export const TransitionSchema = v.object({
	profileId: shortText(100),
	to: v.picklist([
		'accepted',
		'working',
		'input_required',
		'completed',
		'failed',
		'cancelled',
		'expired'
	]),
	leaseToken: v.optional(v.pipe(v.string(), v.maxLength(200))),
	result: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(MAX_HANDOFF_BODY))), null)
});

export async function transitionHandoffUseCase(
	db: Db,
	handoffId: string,
	rawInput: unknown,
	now = Date.now()
): Promise<HandoffView> {
	const parsed = v.safeParse(TransitionSchema, rawInput);
	if (!parsed.success) throw new BridgeError(422, 'Payload transisi tidak valid.');
	const input = parsed.output;
	const row = await getHandoffRow(db, handoffId);
	if (!row) throw new BridgeError(404, 'Handoff tidak ditemukan.');
	const from = row.status as HandoffStatus;
	if (!canTransitionHandoff(from, input.to)) {
		throw new BridgeError(
			409,
			new DomainError(
				'handoff-transition-invalid',
				`Transisi ${from} -> ${input.to} tidak diizinkan.`
			).message
		);
	}
	const isRecipient = input.profileId === row.toProfileId;
	const isSender = input.profileId === row.fromProfileId;
	if (input.to === 'cancelled') {
		if (!isSender && !isRecipient)
			throw new BridgeError(403, 'Hanya pengirim/penerima yang bisa membatalkan.');
	} else if (!isRecipient) {
		throw new BridgeError(403, 'Hanya penerima yang bisa mengubah status handoff ini.');
	}
	// Transisi penerima wajib lease yang masih berlaku, kecuali ack awal
	// lewat claim. Ini mencegah penerima lama menimpa klaim baru.
	if (isRecipient && input.to !== 'cancelled') {
		if (!row.leaseTokenHash || !row.leaseExpiresAt || row.leaseExpiresAt.getTime() <= now) {
			throw new BridgeError(409, 'Lease kedaluwarsa; klaim ulang handoff ini.');
		}
		if (!input.leaseToken) throw new BridgeError(403, 'Lease token wajib untuk transisi ini.');
		const given = await sha256Hex(input.leaseToken);
		if (!timingSafeEqualHex(given, row.leaseTokenHash)) {
			throw new BridgeError(403, 'Lease token tidak cocok.');
		}
	}
	const terminal = isTerminalHandoff(input.to);
	const updated = await db
		.update(schema.handoffs)
		.set({
			status: input.to,
			result: input.result ?? row.result,
			acknowledgedAt: row.acknowledgedAt ?? new Date(now),
			leaseHolderProfileId: terminal ? null : row.leaseHolderProfileId,
			leaseTokenHash: terminal ? null : row.leaseTokenHash,
			leaseExpiresAt: terminal ? null : row.leaseExpiresAt,
			updatedAt: new Date(now)
		})
		.where(and(eq(schema.handoffs.id, handoffId), eq(schema.handoffs.status, from)))
		.returning();
	if (!updated[0]) throw new BridgeError(409, 'Status handoff berubah bersamaan; baca ulang.');
	await audit(db, null, `handoff.${input.to}`, handoffId, input.profileId);
	return toView(updated[0], await labelMap(db));
}

/** Ack penerima tanpa mengubah status. */
export async function ackHandoff(
	db: Db,
	handoffId: string,
	profileId: string,
	now = Date.now()
): Promise<HandoffView> {
	const updated = await db
		.update(schema.handoffs)
		.set({ acknowledgedAt: new Date(now), updatedAt: new Date(now) })
		.where(and(eq(schema.handoffs.id, handoffId), eq(schema.handoffs.toProfileId, profileId)))
		.returning();
	if (!updated[0]) throw new BridgeError(404, 'Handoff tidak ditemukan untuk penerima ini.');
	await audit(db, null, 'handoff.ack', handoffId, profileId);
	return toView(updated[0], await labelMap(db));
}

export type BridgeAuth = 'ok' | 'not-configured' | 'unauthorized';

/** Token bridge terpisah dari token permukaan read-only. */
export async function authorizeBridge(
	authorization: string | null,
	configuredToken: string | undefined
): Promise<BridgeAuth> {
	if (!configuredToken) return 'not-configured';
	const match = /^Bearer\s+(.+)$/i.exec(authorization ?? '');
	if (!match?.[1]) return 'unauthorized';
	const [given, expected] = await Promise.all([
		sha256Hex(match[1].trim()),
		sha256Hex(configuredToken)
	]);
	return timingSafeEqualHex(given, expected) ? 'ok' : 'unauthorized';
}
