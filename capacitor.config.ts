import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Shell Android Musang Online (Capacitor 8).
 *
 * Server Musang tetap berjalan di instance self-hosted pengguna (VPS/Docker);
 * APK ini hanya membungkus shell pemilih instance di `mobile/`. Pengguna
 * memasukkan URL instance-nya sekali, lalu shell membuka instance itu di
 * WebView. Karena host instance tidak diketahui saat build (tiap pengguna
 * beda domain), `allowNavigation` harus wildcard — konsekuensinya halaman
 * instance yang dimuat mendapat akses bridge Capacitor. Mitigasinya: plugin
 * native sengaja minimal (App + SplashScreen saja, tanpa filesystem/kamera/
 * storage sensitif) dan shell hanya menerima URL yang diketik/dikonfirmasi
 * pengguna sendiri. Jangan tambahkan plugin berkuasa besar tanpa meninjau
 * ulang keputusan ini. Lihat docs/release-apk.md.
 */
const config: CapacitorConfig = {
	appId: 'id.aksesekolah.musang',
	appName: 'Musang Online',
	webDir: 'mobile',
	server: {
		androidScheme: 'https',
		// Instance self-hosted bisa di LAN/Tailscale lewat HTTP; shell
		// memperingatkan pengguna bila URL-nya HTTP non-localhost.
		cleartext: true,
		allowNavigation: ['*']
	},
	plugins: {
		SplashScreen: {
			launchShowDuration: 0,
			backgroundColor: '#0f766e',
			showSpinner: false
		}
	}
};

export default config;
