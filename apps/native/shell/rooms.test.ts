import { describe, expect, test } from 'bun:test';
import { addRoom, isRoomId, markRoomOpened, newRoomId, parseRooms, removeRoom } from './rooms.js';

describe('kamar akun shell native', () => {
	test('tambah, tandai dibuka, hapus', () => {
		const id = newRoomId(() => new Uint8Array(16).fill(7));
		expect(isRoomId(id)).toBe(true);
		let rooms = addRoom([], '  akun@contoh.id ', id);
		expect(rooms[0].label).toBe('akun@contoh.id');
		expect(rooms[0].lastOpenedAt).toBeNull();
		rooms = markRoomOpened(rooms, id, 123);
		expect(rooms[0].lastOpenedAt).toBe(123);
		expect(removeRoom(rooms, id)).toHaveLength(0);
	});

	test('label kosong/duplikat ditolak, parse rusak jadi kosong', () => {
		expect(() => addRoom([], '   ')).toThrow();
		const rooms = addRoom([], 'Satu', 'a'.repeat(32));
		expect(() => addRoom(rooms, 'satu', 'b'.repeat(32))).toThrow();
		expect(parseRooms('bukan json')).toEqual([]);
		expect(parseRooms(JSON.stringify([{ id: 'x', label: 'buruk' }]))).toEqual([]);
	});
});
