//! Shell native Musang Online (Tauri 2): desktop Windows/macOS/Linux
//! (AppImage/deb/rpm) + Android/iOS dari satu codebase.
//!
//! Frontend-nya hanya shell statis pemilih instance di `apps/native/shell/`
//! (frontendDist). Server Musang tetap berjalan di instance self-hosted
//! pengguna; shell menyimpan URL instance lalu menavigasi WebView ke sana.
//!
//! KEAMANAN: tidak ada perintah Rust (`#[tauri::command]`) sama sekali dan
//! capabilities (`capabilities/default.json`) hanya `core:default` untuk
//! window lokal, TANPA `remote.urls`. Konsekuensinya halaman instance
//! remote yang dimuat di WebView tidak punya akses IPC/bridge native apa
//! pun — persis seperti membuka instance di browser biasa. Jangan
//! menambahkan remote URL ke capabilities atau perintah berkuasa besar
//! tanpa meninjau ulang keputusan ini.

#[cfg(desktop)]
use tauri::menu::{Menu, MenuItem, Submenu};
use tauri::Manager;

/// URL shell lokal (origin frontendDist) untuk kembali dari instance
/// remote lewat menu desktop. Skema `tauri://` di macOS/Linux,
/// `http://tauri.localhost` di Windows (konvensi Tauri 2,
/// `useHttpsScheme` nonaktif).
#[cfg(all(desktop, windows))]
const SHELL_URL: &str = "http://tauri.localhost/";
#[cfg(all(desktop, not(windows)))]
const SHELL_URL: &str = "tauri://localhost/";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // Desktop: menu "Instance → Ganti instance…" sebagai jalan kembali ke
    // shell setelah WebView menavigasi ke instance remote (di mobile,
    // tombol Back melakukan hal yang sama lewat riwayat WebView).
    #[cfg(desktop)]
    let builder = builder
        .setup(|app| {
            let menu = Menu::default(app.handle())?;
            let ganti =
                MenuItem::with_id(app, "ganti-instance", "Ganti instance…", true, None::<&str>)?;
            let submenu = Submenu::with_items(app, "Instance", true, &[&ganti])?;
            menu.append(&submenu)?;
            app.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            if event.id().as_ref() == "ganti-instance" {
                if let Some(window) = app.get_webview_window("main") {
                    if let Ok(url) = SHELL_URL.parse() {
                        let _ = window.navigate(url);
                    }
                }
            }
        });

    builder
        .run(tauri::generate_context!())
        .expect("gagal menjalankan aplikasi Musang Online");
}
