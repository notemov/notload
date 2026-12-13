mod commands;
#[cfg(target_os = "macos")]
mod mac_tools;
mod state;
mod ytdlp;

use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::analyze_url,
            commands::start_download,
            commands::cancel_download,
            commands::update_engine,
            commands::reveal_in_folder,
            commands::get_default_download_dir,
            commands::read_text_file,
        ])
        .run(tauri::generate_context!())
        .expect("notload başlatılırken hata oluştu");
}
