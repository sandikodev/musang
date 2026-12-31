import { describe, expect, test } from 'bun:test';
import { patchManifest } from './patch-android-rooms';

const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
        <activity android:name=".MainActivity" android:exported="true" />
    </application>
</manifest>
`;

describe('patchManifest kamar Android', () => {
	test('mendaftarkan RoomActivity tidak exported', () => {
		const out = patchManifest(MANIFEST);
		expect(out).toContain('android:name=".RoomActivity"');
		expect(out).toContain('android:exported="false"');
		expect(out.indexOf('.RoomActivity')).toBeLessThan(out.indexOf('</application>'));
	});

	test('idempoten', () => {
		const sekali = patchManifest(MANIFEST);
		expect(patchManifest(sekali)).toBe(sekali);
	});

	test('gagal keras bila template berubah', () => {
		expect(() => patchManifest('<manifest />')).toThrow('</application> tidak ditemukan');
	});
});
