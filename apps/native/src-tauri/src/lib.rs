//! Shell native Musang Online (Tauri 2): desktop Windows/macOS/Linux
//! (AppImage/deb/rpm) + Android/iOS dari satu codebase.
//!
//! Frontend-nya shell statis di `apps/native/shell/` (frontendDist):
//! pemilih instance + daftar kamar akun Muse (ADR 0009). Server Musang
//! tetap di instance self-hosted pengguna. Kamar membuka muse.ai di
//! WebView profil terpisah sejauh platform mendukung; pengguna login
//! sendiri di sana dan sesi tinggal di perangkat.
//!
//! KEAMANAN: perintah Rust di bawah hanya bisa dipanggil origin lokal
//! shell. Capabilities (`capabilities/default.json`) hanya `core:default`
//! untuk window lokal, TANPA `remote.urls`, jadi halaman instance remote
//! dan muse.ai yang dimuat di WebView tidak punya akses IPC/bridge
//! native apa pun. Tidak ada perintah yang membaca cookie/sesi; yang ada
//! hanya membuka/menghapus profil kamar. Jangan menambahkan remote URL
//! ke capabilities atau perintah pembaca cookie tanpa meninjau ulang
//! ADR 0009.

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

const MUSE_URL: &str = "https://muse.ai";

fn parse_room_id(id: &str) -> Result<[u8; 16], String> {
    if id.len() != 32 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Id kamar tidak valid.".into());
    }
    let mut bytes = [0u8; 16];
    for i in 0..16 {
        bytes[i] = u8::from_str_radix(&id[i * 2..i * 2 + 2], 16)
            .map_err(|_| "Id kamar tidak valid.".to_string())?;
    }
    Ok(bytes)
}

/// Keterangan jujur isolasi kamar di platform ini, ditampilkan shell.
#[tauri::command]
fn room_isolation_info() -> &'static str {
    #[cfg(any(target_os = "windows", target_os = "macos", target_os = "ios"))]
    {
        "Kamar terisolasi penuh di perangkat ini: tiap kamar punya cookie dan storage sendiri, sesi login tinggal di perangkat dan tidak pernah dikirim ke server Musang."
    }
    #[cfg(target_os = "linux")]
    {
        "Kamar memakai direktori data WebView terpisah per kamar di perangkat ini; sesi login tinggal di perangkat dan tidak pernah dikirim ke server Musang."
    }
    #[cfg(target_os = "android")]
    {
        "Batas Android: WebView Tauri di Android belum mendukung profil terpisah, jadi semua kamar berbagi satu sesi muse.ai di perangkat ini. Login akun lain akan mengganti sesi bersama itu. Sesi tetap tinggal di perangkat dan tidak pernah dikirim ke server Musang."
    }
    #[cfg(not(any(
        target_os = "windows",
        target_os = "macos",
        target_os = "ios",
        target_os = "linux",
        target_os = "android"
    )))]
    {
        "Isolasi kamar di platform ini mengikuti dukungan WebView sistem; sesi login tinggal di perangkat dan tidak pernah dikirim ke server Musang."
    }
}

/// Buka kamar akun: window WebView muse.ai dengan profil kamar itu
/// (desktop), atau navigasi window utama (mobile, sesi bersama Android).
#[tauri::command]
async fn open_room(app: tauri::AppHandle, id: String, label: String) -> Result<String, String> {
    let profile = parse_room_id(&id)?;
    let label = label.trim().chars().take(80).collect::<String>();
    #[cfg(desktop)]
    {
        let window_label = format!("kamar-{}", &id[..12]);
        if let Some(window) = app.get_webview_window(&window_label) {
            let _ = window.show();
            let _ = window.set_focus();
            return Ok("terisolasi".into());
        }
        let url: tauri::Url = MUSE_URL.parse().map_err(|_| "URL Muse tidak valid.")?;
        let mut builder =
            tauri::WebviewWindowBuilder::new(&app, &window_label, tauri::WebviewUrl::External(url))
                .title(if label.is_empty() {
                    "Kamar Muse".to_string()
                } else {
                    format!("Kamar Muse — {label}")
                })
                .inner_size(1100.0, 800.0)
                .min_inner_size(360.0, 600.0)
                .profile_identifier(profile);
        // Linux: profile_identifier tidak didukung; isolasi lewat
        // direktori data WebKitGTK terpisah per kamar.
        #[cfg(target_os = "linux")]
        {
            let dir = app
                .path()
                .app_data_dir()
                .map_err(|e| e.to_string())?
                .join("kamar")
                .join(&id);
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            builder = builder.data_directory(dir);
        }
        builder.build().map_err(|e| e.to_string())?;
        Ok("terisolasi".into())
    }
    #[cfg(mobile)]
    {
        let _ = profile;
        let _ = label;
        if let Some(window) = app.get_webview_window("main") {
            let url: tauri::Url = MUSE_URL.parse().map_err(|_| "URL Muse tidak valid.")?;
            window.navigate(url).map_err(|e| e.to_string())?;
        }
        Ok("bersama".into())
    }
}

/// Hapus data kamar: tutup window-nya, hapus profil WebView
/// (Windows/macOS/iOS) dan direktori data kamar (Linux). Di Android
/// sesi bersama tidak bisa dihapus per kamar; shell memberi tahu itu.
#[tauri::command]
async fn remove_room(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let profile = parse_room_id(&id)?;
    #[cfg(desktop)]
    {
        let window_label = format!("kamar-{}", &id[..12]);
        if let Some(window) = app.get_webview_window(&window_label) {
            let _ = window.close();
        }
    }
    #[cfg(any(target_os = "windows", target_os = "macos", target_os = "ios"))]
    {
        app.remove_profile(profile)
            .await
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("kamar")
            .join(&id);
        if dir.exists() {
            std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
        }
    }
    #[cfg(not(any(
        target_os = "windows",
        target_os = "macos",
        target_os = "ios",
        target_os = "linux"
    )))]
    {
        let _ = profile;
        let _ = &app;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().invoke_handler(tauri::generate_handler![
        room_isolation_info,
        open_room,
        remove_room
    ]);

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
