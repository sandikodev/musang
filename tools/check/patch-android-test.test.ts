import { describe, expect, test } from 'bun:test';
import { patchGradle } from './patch-android-test';

// Bentuk template Tauri 2.13 (disederhanakan): release sudah minify,
// tanpa signingConfigs/keystore, tanpa shrink/ABI/packaging.
const TEMPLATE = `import java.util.Properties

plugins {
    id("com.android.application")
}

val tauriProperties = Properties()

android {
    compileSdk = 36
    defaultConfig {
        applicationId = "dev.sandiko.musang"
        minSdk = 24
        targetSdk = 36
        versionCode = 1000
        versionName = "0.1.0"
    }
    buildTypes {
        getByName("debug") {
            isDebuggable = true
            isMinifyEnabled = false
        }
        getByName("release") {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}
`;

describe('patchGradle', () => {
	test('menambah signing, packaging, ABI, shrink resources', () => {
		const out = patchGradle(TEMPLATE);
		expect(out).toContain('import java.io.FileInputStream');
		expect(out).toContain('signingConfigs {');
		expect(out).toContain('rootProject.file("keystore.properties")');
		expect(out).toContain('useLegacyPackaging = true');
		expect(out).toContain('abiFilters += "arm64-v8a"');
		expect(out).toContain('isShrinkResources = true');
		expect(out).toContain('signingConfig = signingConfigs.getByName("release")');
		// Debug tetap tidak diminify.
		expect(out).toContain('isDebuggable = true');
	});

	test('idempoten', () => {
		const once = patchGradle(TEMPLATE);
		expect(patchGradle(once)).toBe(once);
	});

	test('gagal keras bila template berubah bentuk', () => {
		expect(() => patchGradle('android {}\n')).toThrow();
	});
});
