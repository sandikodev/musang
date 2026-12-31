import { describe, expect, test } from 'bun:test';
import { createDb } from '../db';
import { migrate } from '../migrate';
import * as schema from '../schema';
import {
	listPersonas,
	personaNameFromLabel,
	seedPersonasFromLabels,
	upsertPersona
} from './bridge';
import { addProfilesByEmail } from './profiles';

const now = Date.parse('2026-12-31T12:00:00Z');

describe('personaNameFromLabel', () => {
	test('label biasa apa adanya, label email dipotong, kosong jatuh ke id', () => {
		expect(personaNameFromLabel('inti', 'p1')).toBe('inti');
		expect(personaNameFromLabel('seseorang@contoh.id', 'p2')).toBe('seseorang');
		expect(personaNameFromLabel('  ', '12345678-aaaa')).toBe('akun-12345678');
		expect(personaNameFromLabel('x'.repeat(100), 'p3')).toHaveLength(80);
		// Karakter kontrol/escape terminal dari label impor dibuang.
		expect(personaNameFromLabel('jahat\u001b[31m\nbaru@contoh.id', 'p4')).not.toContain('\u001b');
		expect(personaNameFromLabel('jahat\u001b[31m\nbaru@contoh.id', 'p4')).not.toContain('\n');
	});
});

describe('seedPersonasFromLabels', () => {
	test('membuat persona dari label tanpa email penuh, idempoten, tidak menimpa', async () => {
		const created = createDb(':memory:');
		const db = created.db;
		migrate(created.sqlite);
		await addProfilesByEmail(db, ['inti@contoh.id', 'cadangan@contoh.id']);
		const profiles = await db.select().from(schema.monitoredProfiles);
		const inti = profiles.find((profile) => profile.label === 'inti');
		if (!inti) throw new Error('profil inti hilang');
		// Satu persona sudah diatur admin: seed tidak boleh menimpanya.
		await upsertPersona(
			db,
			{ id: 'admin-1', role: 'admin' },
			inti.id,
			{ name: 'Penjaga Malam', role: 'reviewer' },
			now
		);

		const first = await seedPersonasFromLabels(db, now);
		expect(first).toEqual({ created: ['cadangan'], existing: ['Penjaga Malam'], total: 2 });

		const personas = await listPersonas(db, now);
		expect(personas.every((persona) => persona.registered)).toBe(true);
		expect(JSON.stringify(personas)).not.toContain('@contoh.id');
		const seeded = personas.find((persona) => persona.label === 'cadangan');
		expect(seeded?.name).toBe('cadangan');
		expect(seeded?.role).toBe('');
		expect(seeded?.skills).toEqual([]);
		expect(seeded?.capabilities).toEqual([]);
		expect(seeded?.soul).toBeNull();
		expect(seeded?.memoryScope).toBe('pribadi');
		expect(seeded?.trust).toBe('sedang');
		expect(personas.find((persona) => persona.label === 'inti')?.name).toBe('Penjaga Malam');

		const second = await seedPersonasFromLabels(db, now + 1000);
		expect(second.created).toEqual([]);
		expect(second.existing.sort()).toEqual(['Penjaga Malam', 'cadangan']);
		const rows = await db.select().from(schema.personas);
		expect(rows).toHaveLength(2);
	});

	test('label berbentuk email penuh tidak bocor ke hasil seed', async () => {
		const created = createDb(':memory:');
		const db = created.db;
		migrate(created.sqlite);
		await db.insert(schema.monitoredProfiles).values({
			id: 'p-impor',
			email: 'impor@contoh.id',
			label: 'impor@contoh.id',
			createdAt: new Date(now),
			updatedAt: new Date(now)
		});
		const result = await seedPersonasFromLabels(db, now);
		expect(result.created).toEqual(['impor']);
		expect(JSON.stringify(result)).not.toContain('@contoh.id');
	});

	test('tanpa profil hasil kosong jujur', async () => {
		const created = createDb(':memory:');
		migrate(created.sqlite);
		expect(await seedPersonasFromLabels(created.db, now)).toEqual({
			created: [],
			existing: [],
			total: 0
		});
	});
});
