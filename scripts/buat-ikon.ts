/**
 * Membuat favicon + ikon PWA dari maskot Musang.
 * Geometri maskot hidup di scripts/buat-aset-oss.py (satu sumber untuk
 * SVG + PNG), jadi script ini hanya meneruskannya.
 * Jalankan ulang bila ikon berubah: bun run ikon:buat
 */
const proc = Bun.spawnSync(['python3', 'scripts/buat-aset-oss.py', '--ikon'], {
	stdout: 'inherit',
	stderr: 'inherit'
});
if (proc.exitCode !== 0) {
	throw new Error(`buat-aset-oss.py --ikon gagal (exit ${proc.exitCode})`);
}
