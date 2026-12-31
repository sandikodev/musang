// Patch proyek Android hasil `tauri android init` (gen/ tidak ter-commit)
// untuk APK test ramping: profil release Rust + R8 + shrink resources +
// ABI arm64-v8a saja + native lib terkompresi di APK + signing dari
// keystore.properties (di CI: debug keystore ephemeral, bukan keystore
// produksi). Idempoten; gagal keras bila bentuk template berubah.
import { readFileSync, writeFileSync } from 'node:fs';

const MARKER = '// musang-test-patch';

export function patchGradle(source: string): string {
	if (source.includes(MARKER)) return source;
	let out = source;

	if (!out.includes('import java.io.FileInputStream')) {
		out = `import java.io.FileInputStream\n${out}`;
	}
	if (!out.includes('import java.util.Properties')) {
		out = out.replace(
			'import java.io.FileInputStream\n',
			'import java.io.FileInputStream\nimport java.util.Properties\n'
		);
	}

	// ABI tunggal untuk APK test: tanpa ini Gradle bisa mengemas .so
	// arsitektur lain yang tidak pernah dipakai penguji arm64.
	const versionName = out.match(/^[ \t]*versionName = .*$/m);
	if (!versionName) throw new Error('versionName tidak ditemukan di build.gradle.kts');
	out = out.replace(
		versionName[0],
		`${versionName[0]}\n        ndk {\n            abiFilters += "arm64-v8a"\n        }`
	);

	const signingAndPackaging = `    ${MARKER}: signing test + kompresi native lib.
    signingConfigs {
        create("release") {
            val keystorePropertiesFile = rootProject.file("keystore.properties")
            val keystoreProperties = Properties()
            if (keystorePropertiesFile.exists()) {
                keystoreProperties.load(FileInputStream(keystorePropertiesFile))
                keyAlias = keystoreProperties["keyAlias"] as String
                keyPassword = keystoreProperties["password"] as String
                storeFile = file(keystoreProperties["storeFile"] as String)
                storePassword = keystoreProperties["password"] as String
            }
        }
    }
    packaging {
        jniLibs {
            // Legacy packaging mengompresi .so di dalam APK (unduhan
            // jauh lebih kecil); tanpa ini .so tersimpan mentah.
            useLegacyPackaging = true
        }
    }
`;
	if (!out.includes('signingConfigs {')) {
		if (!out.includes('    buildTypes {')) {
			throw new Error('buildTypes tidak ditemukan di build.gradle.kts');
		}
		out = out.replace('    buildTypes {', `${signingAndPackaging}    buildTypes {`);
	} else if (!out.includes('useLegacyPackaging')) {
		out = out.replace('    buildTypes {', `${signingAndPackaging}    buildTypes {`);
	}

	// Varian release: R8 + shrink resources + signing test.
	const release = out.match(/getByName\("release"\) \{([\s\S]*?)\n {8}\}/);
	if (!release?.[1]) throw new Error('buildType release tidak ditemukan di build.gradle.kts');
	let body = release[1];
	body = body.replace('isMinifyEnabled = false', 'isMinifyEnabled = true');
	if (!body.includes('isMinifyEnabled')) {
		body = `\n            isMinifyEnabled = true${body}`;
	}
	if (!body.includes('isShrinkResources')) {
		body = body.replace(
			'isMinifyEnabled = true',
			'isMinifyEnabled = true\n            isShrinkResources = true'
		);
	}
	if (!body.includes('signingConfig')) {
		body = `${body}\n            signingConfig = signingConfigs.getByName("release")`;
	}
	out = out.replace(release[0], `getByName("release") {${body}\n        }`);

	return out;
}

if (import.meta.main) {
	const path = process.argv[2] ?? 'apps/native/src-tauri/gen/android/app/build.gradle.kts';
	const before = readFileSync(path, 'utf8');
	const after = patchGradle(before);
	writeFileSync(path, after);
	console.log(
		after === before
			? `patch-android-test: ${path} sudah ter-patch`
			: `patch-android-test: ${path} ter-patch untuk APK test ramping`
	);
}
