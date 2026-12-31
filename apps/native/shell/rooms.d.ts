export interface Room {
	id: string;
	label: string;
	lastOpenedAt: number | null;
}
export declare const KUNCI_KAMAR: string;
export declare function normalizeRoomLabel(label: string): string;
export declare function newRoomId(random?: () => Uint8Array): string;
export declare function isRoomId(id: string): boolean;
export declare function parseRooms(raw: string | null): Room[];
export declare function addRoom(rooms: Room[], label: string, id?: string): Room[];
export declare function removeRoom(rooms: Room[], id: string): Room[];
export declare function markRoomOpened(rooms: Room[], id: string, now?: number): Room[];
