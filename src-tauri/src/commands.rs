use tauri::{AppHandle, State};

use crate::state::AppState;
use crate::ytdlp::{
    self, DownloadOptions, DownloadResult, VideoInfo,
};

#[tauri::command]
pub async fn analyze_url(url: String) -> Result<VideoInfo, String> {
    ytdlp::analyze_url(&url).await
}

#[tauri::command]
pub async fn start_download(
    app: AppHandle,
    state: State<'_, AppState>,
    options: DownloadOptions,
) -> Result<DownloadResult, String> {
    ytdlp::run_download(app, &state, options).await
}

#[tauri::command]
pub fn cancel_download(state: State<'_, AppState>) -> Result<(), String> {
    ytdlp::cancel_active_download(&state)
}

#[tauri::command]
pub async fn update_engine() -> Result<String, String> {
    ytdlp::update_ytdlp_engine().await
}

#[tauri::command]
pub fn reveal_in_folder(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let normalized = path.replace('/', "\\");
        std::process::Command::new("explorer")
            .args(["/select,", &normalized])
            .spawn()
            .map_err(|e| format!("Klasör açılamadı: {}", e))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Bu komut yalnızca Windows'ta desteklenir.".to_string())
    }
}

#[tauri::command]
pub fn get_default_download_dir() -> Result<String, String> {
    dirs::download_dir()
        .or_else(dirs::home_dir)
        .map(|p| p.to_string_lossy().to_string())
        .ok_or_else(|| "Varsayılan İndirilenler klasörü bulunamadı.".to_string())
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    let meta = std::fs::metadata(&path).map_err(|e| format!("Dosya okunamadı: {}", e))?;
    if meta.len() > 256 * 1024 {
        return Err("Dosya boyutu çok büyük (maks. 256 KB).".to_string());
    }
    std::fs::read_to_string(&path).map_err(|e| format!("Dosya okunamadı: {}", e))
}
