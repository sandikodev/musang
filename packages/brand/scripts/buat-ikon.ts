/**
 * Membuat favicon + ikon PWA dari maskot Musang.
 * Geometri maskot hidup di buat-aset-oss.py di folder yang sama (satu
 * sumber untuk SVG + PNG), jadi script ini hanya meneruskannya.
 * Jalankan ulang bila ikon berubah: bun run brand:icons
 */
import { join } from 'node:path';

const proc = Bun.spawnSync(['python3', join(import.meta.dir, 'buat-aset-oss.py'), '--ikon'], {
	stdout: 'inherit',
	stderr: 'inherit'
});
if (proc.exitCode !== 0) {
	throw new Error(`buat-aset-oss.py --ikon gagal (exit ${proc.exitCode})`);
}
