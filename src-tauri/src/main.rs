// Jendela konsol tambahan di Windows saat rilis — jangan dihapus.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    musang_online_lib::run()
}
