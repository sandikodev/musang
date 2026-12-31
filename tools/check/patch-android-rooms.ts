// Patch proyek Android hasil `tauri android init` (gen/ tidak ter-commit)
// untuk kamar akun terisolasi Android (ADR 0009): salin sumber Kotlin
// kamar dari apps/native/android-rooms/ ke proyek gen dan daftarkan
// RoomActivity di AndroidManifest. Idempoten; gagal keras bila bentuk
// template berubah. Jalankan setelah `tauri android init`, sebelum build.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ACTIVITY = `        <!-- musang-rooms-patch: kamar akun Muse terisolasi (ADR 0009) -->
        <activity
            android:name=".RoomActivity"
            android:exported="false"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode" />
`;

export function patchManifest(source: string): string {
	if (source.includes('.RoomActivity')) return source;
	if (!source.includes('</application>')) {
		throw new Error('</application> tidak ditemukan di AndroidManifest.xml');
	}
	return source.replace('</application>', `${ACTIVITY}    </application>`);
}

const SUMBER = ['RoomActivity.kt', 'RoomPlugin.kt'];

if (import.meta.main) {
	const genAndroid = process.argv[2] ?? 'apps/native/src-tauri/gen/android';
	const tujuanDir = join(genAndroid, 'app/src/main/java/dev/sandiko/musang');
	mkdirSync(tujuanDir, { recursive: true });
	for (const berkas of SUMBER) {
		copyFileSync(join('apps/native/android-rooms', berkas), join(tujuanDir, berkas));
	}
	const manifestPath = join(genAndroid, 'app/src/main/AndroidManifest.xml');
	mkdirSync(dirname(manifestPath), { recursive: true });
	const before = readFileSync(manifestPath, 'utf8');
	const after = patchManifest(before);
	writeFileSync(manifestPath, after);
	console.log(
		`patch-android-rooms: ${SUMBER.join(', ')} tersalin, manifest ${
			after === before ? 'sudah ter-patch' : 'ter-patch'
		}`
	);
}
