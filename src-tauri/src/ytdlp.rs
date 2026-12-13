use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Instant;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

use crate::state::AppState;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const STANDARD_HEIGHTS: [u32; 9] = [144, 240, 360, 480, 720, 1080, 1440, 2160, 4320];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolutionOption {
    pub height: u32,
    pub label: String,
    pub hint: String,
    pub is_max: bool,
    pub estimated_size: Option<u64>,
    pub native_fps_list: Vec<u32>,
    pub needs_scale: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoInfo {
    pub url: String,
    pub title: String,
    pub thumbnail: Option<String>,
    pub duration: f64,
    pub uploader: String,
    pub platform: String,
    pub max_height: u32,
    pub resolutions: Vec<ResolutionOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadOptions {
    pub url: String,
    pub mode: String,
    pub target_height: Option<u32>,
    pub target_fps: Option<u32>,
    pub force_fps: Option<bool>,
    pub needs_scale: Option<bool>,
    pub audio_format: Option<String>,
    pub output_dir: String,
    pub cut_enabled: bool,
    pub start_sec: Option<f64>,
    pub end_sec: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressPayload {
    pub percent: f64,
    pub speed: String,
    pub eta_seconds: Option<u64>,
    pub stage: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadResult {
    pub file_path: String,
    pub file_size: u64,
    pub elapsed_seconds: u64,
    pub avg_speed_mbps: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct YtDlpRawJson {
    title: Option<String>,
    thumbnail: Option<String>,
    duration: Option<f64>,
    uploader: Option<String>,
    channel: Option<String>,
    uploader_id: Option<String>,
    extractor_key: Option<String>,
    extractor: Option<String>,
    formats: Option<Vec<YtDlpRawFormat>>,
}

#[derive(Debug, Deserialize)]
struct YtDlpRawFormat {
    format_id: Option<String>,
    vcodec: Option<String>,
    acodec: Option<String>,
    height: Option<u32>,
    fps: Option<f64>,
    tbr: Option<f64>,
    filesize: Option<u64>,
    filesize_approx: Option<u64>,
}

#[allow(unused_mut)]
pub fn hidden_tokio_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    // macOS/Linux: run each tool in its own process group so cancelling can kill the
    // whole tree (yt-dlp_macos is a PyInstaller binary that runs as a parent + child,
    // and yt-dlp starts ffmpeg as a child too).
    #[cfg(unix)]
    {
        cmd.process_group(0);
    }
    cmd
}

#[allow(unused_mut)]
pub fn hidden_std_command(program: &str) -> std::process::Command {
    let mut cmd = std::process::Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub fn local_bin_dir() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join("notload").join("bin"))
}

fn bundled_binary_path(exe_name: &str) -> Option<PathBuf> {
    let curr_exe = std::env::current_exe().ok()?;
    let exe_dir = curr_exe.parent()?;
    let candidates = [
        exe_dir.join("resources").join("bin").join(exe_name),
        exe_dir.join("bin").join(exe_name),
        exe_dir.join(exe_name),
        exe_dir.join("..").join("Resources").join("resources").join("bin").join(exe_name),
        exe_dir.join("..").join("Resources").join("bin").join(exe_name),
    ];
    candidates.into_iter().find(|p| p.is_file())
}

/// macOS: make a helper binary executable and remove the Gatekeeper quarantine flag.
/// A quarantined, non-notarized helper (yt-dlp / ffmpeg) is blocked when the app starts it.
#[cfg(target_os = "macos")]
fn make_runnable_on_macos(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    if let Ok(meta) = std::fs::metadata(path) {
        let mut perms = meta.permissions();
        if perms.mode() & 0o111 != 0o111 {
            perms.set_mode(0o755);
            let _ = std::fs::set_permissions(path, perms);
        }
    }
    let _ = std::process::Command::new("/usr/bin/xattr")
        .args(["-d", "com.apple.quarantine"])
        .arg(path)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

/// macOS: copy the helper binaries bundled inside notload.app to
/// ~/Library/Application Support/notload/bin and run them from there. The app bundle
/// may be read-only (App Translocation, or run straight from the .dmg) and its files carry
/// the download quarantine flag. A copy outside the bundle can also be updated with
/// `yt-dlp -U` without breaking the app's signature.
#[cfg(target_os = "macos")]
fn install_bundled_binary_macos(exe_name: &str) -> Option<PathBuf> {
    let bin_dir = local_bin_dir()?;
    let target = bin_dir.join(exe_name);
    if target.is_file() {
        return Some(target);
    }
    let bundled = bundled_binary_path(exe_name)?;
    std::fs::create_dir_all(&bin_dir).ok()?;
    let tmp = bin_dir.join(format!("{}.notload_tmp", exe_name));
    let _ = std::fs::remove_file(&tmp);
    std::fs::copy(&bundled, &tmp).ok()?;
    make_runnable_on_macos(&tmp);
    // Rename instead of overwriting in place, so macOS never sees a signed binary change under the same path.
    std::fs::rename(&tmp, &target).ok()?;
    Some(target)
}

pub fn resolve_binary(name: &str) -> String {
    let exe_name = if cfg!(target_os = "windows") {
        format!("{}.exe", name)
    } else {
        name.to_string()
    };

    #[cfg(target_os = "macos")]
    {
        if let Some(path) = install_bundled_binary_macos(&exe_name) {
            return path.to_string_lossy().to_string();
        }
    }

    if let Some(path) = bundled_binary_path(&exe_name) {
        #[cfg(target_os = "macos")]
        make_runnable_on_macos(&path);
        return path.to_string_lossy().to_string();
    }

    if let Some(bin_dir) = local_bin_dir() {
        let local_path = bin_dir.join(&exe_name);
        if local_path.exists() {
            return local_path.to_string_lossy().to_string();
        }
    }

    #[cfg(target_os = "macos")]
    {
        for p in [
            format!("/opt/homebrew/bin/{}", exe_name),
            format!("/usr/local/bin/{}", exe_name),
        ] {
            if Path::new(&p).exists() {
                return p;
            }
        }
    }

    name.to_string()
}

pub async fn ensure_ytdlp_available() -> String {
    let resolved = resolve_binary("yt-dlp");
    if Path::new(&resolved).exists() {
        return resolved;
    }

    if let Ok(status) = hidden_tokio_command(&resolved)
        .arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .await
    {
        if status.success() {
            return resolved;
        }
    }

    if let Some(bin_dir) = local_bin_dir() {
        let _ = std::fs::create_dir_all(&bin_dir);
        let exe_name = if cfg!(target_os = "windows") {
            "yt-dlp.exe"
        } else {
            "yt-dlp"
        };
        let target = bin_dir.join(exe_name);
        let url = if cfg!(target_os = "windows") {
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
        } else if cfg!(target_os = "macos") {
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos"
        } else {
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"
        };

        let dl_ok = hidden_tokio_command("curl")
            .args(["-L", "--fail", "-o", &target.to_string_lossy(), url])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .await
            .map(|s| s.success())
            .unwrap_or(false);

        if dl_ok && target.exists() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if let Ok(meta) = std::fs::metadata(&target) {
                    let mut perms = meta.permissions();
                    perms.set_mode(0o755);
                    let _ = std::fs::set_permissions(&target, perms);
                }
            }
            return target.to_string_lossy().to_string();
        }
    }

    resolved
}

pub async fn ensure_ffmpeg_available() -> String {
    let resolved = resolve_binary("ffmpeg");
    if Path::new(&resolved).exists() {
        return resolved;
    }

    if let Ok(status) = hidden_tokio_command(&resolved)
        .arg("-version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .await
    {
        if status.success() {
            return resolved;
        }
    }

    #[cfg(target_os = "macos")]
    if let Some(bin_dir) = local_bin_dir() {
        let _ = std::fs::create_dir_all(&bin_dir);
        let target = bin_dir.join("ffmpeg");
        let url = if cfg!(target_arch = "aarch64") {
            "https://github.com/eugeneware/ffmpeg-static/releases/latest/download/ffmpeg-darwin-arm64"
        } else {
            "https://github.com/eugeneware/ffmpeg-static/releases/latest/download/ffmpeg-darwin-x64"
        };
        let dl_ok = hidden_tokio_command("curl")
            .args(["-L", "--fail", "-o", &target.to_string_lossy(), url])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .await
            .map(|s| s.success())
            .unwrap_or(false);

        if dl_ok && target.exists() {
            use std::os::unix::fs::PermissionsExt;
            if let Ok(meta) = std::fs::metadata(&target) {
                let mut perms = meta.permissions();
                perms.set_mode(0o755);
                let _ = std::fs::set_permissions(&target, perms);
            }
            return target.to_string_lossy().to_string();
        }
    }

    resolved
}

fn resolution_label_and_hint(height: u32) -> (String, String) {
    match height {
        144 => ("144p".into(), "Çok Hafif".into()),
        240 => ("240p".into(), "Veri Dostu".into()),
        360 => ("360p".into(), "Standart".into()),
        480 => ("480p".into(), "SD".into()),
        720 => ("720p".into(), "HD".into()),
        1080 => ("1080p".into(), "Full HD".into()),
        1440 => ("1440p (2K)".into(), "2K QHD".into()),
        2160 => ("2160p (4K)".into(), "4K UHD".into()),
        4320 => ("4320p (8K)".into(), "8K UHD".into()),
        _ => (format!("{}p", height), "Maksimum".into()),
    }
}

fn normalize_fps(raw_fps: f64) -> Option<u32> {
    if raw_fps <= 1.0 {
        return None;
    }
    let rounded = raw_fps.round() as u32;
    let snapped = match rounded {
        23..=25 => 24,
        29..=31 => 30,
        58..=62 => 60,
        118..=122 => 120,
        other => other,
    };
    Some(snapped)
}

fn normalize_platform(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("youtube") {
        "YouTube".to_string()
    } else if lower.contains("tiktok") {
        "TikTok".to_string()
    } else if lower.contains("instagram") {
        "Instagram".to_string()
    } else if lower.contains("twitter") || lower == "x" {
        "X (Twitter)".to_string()
    } else if lower.contains("twitch") {
        "Twitch".to_string()
    } else if lower.contains("reddit") {
        "Reddit".to_string()
    } else if lower.contains("vimeo") {
        "Vimeo".to_string()
    } else if lower.contains("dailymotion") {
        "Dailymotion".to_string()
    } else if lower.contains("facebook") {
        "Facebook".to_string()
    } else {
        raw.to_string()
    }
}

fn translate_ytdlp_error(stderr: &str) -> String {
    let lower = stderr.to_lowercase();
    if lower.contains("is not a valid url") || lower.contains("unsupported url") {
        "Geçersiz veya desteklenmeyen video bağlantısı.".to_string()
    } else if lower.contains("private video") || lower.contains("sign in to confirm") {
        "Bu video gizli veya oturum açma gerektiriyor.".to_string()
    } else if lower.contains("video unavailable") || lower.contains("not available") {
        "Bu video şu anda kullanılamıyor veya kaldırılmış.".to_string()
    } else if lower.contains("unable to resolve host")
        || lower.contains("network is unreachable")
        || lower.contains("connection refused")
        || lower.contains("timed out")
    {
        "Ağ bağlantısı kurulamadı. İnternet bağlantınızı kontrol edin.".to_string()
    } else if lower.contains("copyright") {
        "Bu içerik telif hakkı nedeniyle engellenmiş.".to_string()
    } else if lower.contains("requested format is not available") {
        "Seçilen video formatı bu kaynak için kullanılamıyor.".to_string()
    } else {
        let first_err = stderr
            .lines()
            .find(|l| l.contains("ERROR:"))
            .unwrap_or(stderr.lines().last().unwrap_or("Bilinmeyen bir hata oluştu."))
            .replace("ERROR:", "")
            .trim()
            .to_string();
        if first_err.is_empty() {
            "Video analiz edilirken bir hata oluştu.".to_string()
        } else {
            format!("İşlem hatası: {}", first_err)
        }
    }
}

pub async fn analyze_url(url: &str) -> Result<VideoInfo, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() || (!trimmed.starts_with("http://") && !trimmed.starts_with("https://")) {
        return Err("Lütfen geçerli bir http:// veya https:// video bağlantısı girin.".to_string());
    }

    let ytdlp = ensure_ytdlp_available().await;
    let output = hidden_tokio_command(&ytdlp)
        .args([
            "--dump-single-json",
            "--no-playlist",
            "--no-warnings",
            "--encoding",
            "utf-8",
            trimmed,
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .await
        .map_err(|e| {
            format!(
                "yt-dlp çalıştırılamadı ({}). Sistemde yt-dlp kurulu olduğundan emin olun.",
                e
            )
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(translate_ytdlp_error(&stderr));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let raw: YtDlpRawJson = serde_json::from_str(&stdout)
        .map_err(|e| format!("Video bilgileri ayrıştırılamadı: {}", e))?;

    let raw_formats = raw.formats.unwrap_or_default();
    let duration = raw.duration.unwrap_or(0.0);

    let best_audio_size: u64 = raw_formats
        .iter()
        .filter(|f| {
            let v = f.vcodec.as_deref().unwrap_or("none");
            let a = f.acodec.as_deref().unwrap_or("none");
            v == "none" && a != "none"
        })
        .filter_map(|f| f.filesize.or(f.filesize_approx))
        .max()
        .unwrap_or(0);

    let video_formats: Vec<&YtDlpRawFormat> = raw_formats
        .iter()
        .filter(|f| {
            let v = f.vcodec.as_deref().unwrap_or("none");
            let id = f.format_id.as_deref().unwrap_or("");
            v != "none" && !v.is_empty() && !id.is_empty() && f.height.unwrap_or(0) > 0
        })
        .collect();

    let max_height = video_formats
        .iter()
        .filter_map(|f| f.height)
        .max()
        .unwrap_or(0);

    let min_available_height = video_formats
        .iter()
        .filter_map(|f| f.height)
        .min()
        .unwrap_or(0);

    let mut target_heights: Vec<u32> = STANDARD_HEIGHTS
        .iter()
        .copied()
        .filter(|&h| h <= max_height)
        .collect();

    if max_height > 0 && !target_heights.contains(&max_height) {
        target_heights.push(max_height);
    }

    let mut resolutions: Vec<ResolutionOption> = Vec::new();

    for &h in &target_heights {
        let exact_matches: Vec<&&YtDlpRawFormat> = video_formats
            .iter()
            .filter(|f| f.height == Some(h))
            .collect();

        let fallback_matches: Vec<&&YtDlpRawFormat> = if exact_matches.is_empty() {
            let mut closest_le: Vec<&&YtDlpRawFormat> = video_formats
                .iter()
                .filter(|f| f.height.unwrap_or(0) <= h)
                .collect();
            if closest_le.is_empty() {
                video_formats.iter().collect()
            } else {
                let best_h = closest_le
                    .iter()
                    .filter_map(|f| f.height)
                    .max()
                    .unwrap_or(0);
                closest_le.retain(|f| f.height == Some(best_h));
                closest_le
            }
        } else {
            exact_matches.clone()
        };

        let mut fps_set: HashSet<u32> = HashSet::new();
        for f in &fallback_matches {
            if let Some(fps) = f.fps.and_then(normalize_fps) {
                fps_set.insert(fps);
            }
        }
        let mut native_fps_list: Vec<u32> = fps_set.into_iter().collect();
        native_fps_list.sort_unstable();

        let best_fmt = fallback_matches.iter().max_by(|a, b| {
            let ta = a.tbr.unwrap_or(0.0);
            let tb = b.tbr.unwrap_or(0.0);
            ta.partial_cmp(&tb).unwrap_or(std::cmp::Ordering::Equal)
        });

        let estimated_size = best_fmt.and_then(|f| {
            let acodec = f.acodec.as_deref().unwrap_or("none");
            let has_audio = acodec != "none" && !acodec.is_empty();
            let base_vsize = f.filesize.or(f.filesize_approx).or_else(|| {
                if duration > 0.0 {
                    f.tbr.map(|tbr| ((tbr * 1000.0 / 8.0) * duration) as u64)
                } else {
                    None
                }
            });
            base_vsize.map(|vs| {
                let scaled_vs = if exact_matches.is_empty() {
                    if let Some(src_h) = f.height {
                        if src_h > h && src_h > 0 {
                            ((vs as f64) * ((h as f64) / (src_h as f64)).powi(2)).max(100_000.0)
                                as u64
                        } else {
                            vs
                        }
                    } else {
                        vs
                    }
                } else {
                    vs
                };
                if has_audio {
                    scaled_vs
                } else {
                    scaled_vs + best_audio_size
                }
            })
        });

        let needs_scale = min_available_height > h;
        let (label, hint) = resolution_label_and_hint(h);

        resolutions.push(ResolutionOption {
            height: h,
            label,
            hint,
            is_max: h == max_height,
            estimated_size,
            native_fps_list,
            needs_scale,
        });
    }

    let platform_raw = raw
        .extractor_key
        .or(raw.extractor)
        .unwrap_or_else(|| "Video".to_string());
    let uploader = raw
        .uploader
        .or(raw.channel)
        .or(raw.uploader_id)
        .unwrap_or_else(|| "Bilinmeyen Kanal".to_string());

    Ok(VideoInfo {
        url: trimmed.to_string(),
        title: raw.title.unwrap_or_else(|| "Başlıksız Video".to_string()),
        thumbnail: raw.thumbnail,
        duration,
        uploader,
        platform: normalize_platform(&platform_raw),
        max_height,
        resolutions,
    })
}

fn format_filename_time(sec: f64) -> String {
    let total = sec.max(0.0).floor() as u64;
    let h = total / 3600;
    let m = (total % 3600) / 60;
    let s = total % 60;
    if h > 0 {
        format!("{:02}-{:02}-{:02}", h, m, s)
    } else {
        format!("{:02}-{:02}", m, s)
    }
}

// Keep the guard alive until yt-dlp has exited and moved the finished file.
fn download_workspace(output: &Path) -> std::io::Result<tempfile::TempDir> {
    std::fs::create_dir_all(output)?;
    tempfile::Builder::new().prefix(".notload-").tempdir_in(output)
}

#[cfg(test)]
mod tests {
    use super::download_workspace;

    #[test]
    fn cancellation_only_removes_its_own_workspace() {
        let output = tempfile::tempdir().unwrap();
        let other = download_workspace(output.path()).unwrap();
        let current = download_workspace(output.path()).unwrap();
        let part = current.path().join("current.part");
        std::fs::write(&part, b"partial").unwrap();
        let protected = [
            output.path().join("other.part"),
            output.path().join("other.ytdl"),
            output.path().join("other.part-Frag1"),
            output.path().join("finished.mp4"),
            other.path().join("concurrent.part"),
        ];
        for file in &protected {
            std::fs::write(file, b"keep").unwrap();
        }
        drop(current);
        assert!(!part.exists());
        for file in &protected {
            assert_eq!(std::fs::read(file).unwrap(), b"keep");
        }
    }
}

fn parse_speed_bytes_per_sec(speed_str: &str) -> Option<f64> {
    let cleaned = speed_str.trim();
    if cleaned.is_empty() || cleaned == "NA" || cleaned == "Unknown" {
        return None;
    }
    let without_s = cleaned.trim_end_matches("/s").trim();
    let units: [(&str, f64); 8] = [
        ("GiB", 1024.0 * 1024.0 * 1024.0),
        ("MiB", 1024.0 * 1024.0),
        ("KiB", 1024.0),
        ("GB", 1_000_000_000.0),
        ("MB", 1_000_000.0),
        ("KB", 1_000.0),
        ("B", 1.0),
        ("iB", 1.0),
    ];
    for (suffix, mult) in units {
        if let Some(num_part) = without_s.strip_suffix(suffix) {
            if let Ok(val) = num_part.trim().parse::<f64>() {
                if val > 0.0 {
                    return Some(val * mult);
                }
            }
        }
    }
    None
}

async fn postprocess_video_with_ffmpeg(
    ffmpeg_bin: &str,
    input_path: &str,
    target_height: Option<u32>,
    target_fps: Option<u32>,
    state: &AppState,
) -> Result<(), String> {
    let in_p = Path::new(input_path);
    let parent = in_p.parent().unwrap_or_else(|| Path::new("."));
    let stem = in_p
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");
    let ext = in_p.extension().and_then(|e| e.to_str()).unwrap_or("mp4");
    let temp_out = parent.join(format!("{}.notload_tmp.{}", stem, ext));
    let temp_out_str = temp_out.to_string_lossy().to_string();

    let mut args: Vec<String> = vec!["-y".into(), "-i".into(), input_path.to_string()];

    if let Some(h) = target_height {
        args.push("-vf".into());
        args.push(format!("scale=-2:{}", h));
    }

    if let Some(fps) = target_fps {
        args.push("-r".into());
        args.push(fps.to_string());
    }

    args.extend([
        "-c:v".into(),
        "libx264".into(),
        "-preset".into(),
        "veryfast".into(),
        "-crf".into(),
        "18".into(),
        "-c:a".into(),
        "aac".into(),
        "-movflags".into(),
        "+faststart".into(),
        temp_out_str.clone(),
    ]);

    let child = hidden_tokio_command(ffmpeg_bin)
        .args(&args)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("FFmpeg dönüştürme başlatılamadı: {}", e))?;

    if let Some(pid) = child.id() {
        if let Ok(mut guard) = state.active_pid.lock() {
            *guard = Some(pid);
        }
    }

    let output = child
        .wait_with_output()
        .await
        .map_err(|e| format!("FFmpeg işlemi başarısız: {}", e))?;

    if let Ok(mut guard) = state.active_pid.lock() {
        *guard = None;
    }

    let was_cancelled = state.cancelled.lock().map(|g| *g).unwrap_or(false);
    if was_cancelled {
        let _ = std::fs::remove_file(&temp_out);
        return Err("İndirme kullanıcı tarafından iptal edildi.".to_string());
    }

    if !output.status.success() {
        let _ = std::fs::remove_file(&temp_out);
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!("FFmpeg dönüştürme hatası: {}", err.lines().last().unwrap_or("")));
    }

    std::fs::rename(&temp_out, in_p).map_err(|e| format!("Çıktı dosyası taşınamadı: {}", e))?;
    Ok(())
}

pub async fn run_download(
    app: AppHandle,
    state: &AppState,
    opts: DownloadOptions,
) -> Result<DownloadResult, String> {
    let started_at = Instant::now();

    {
        let mut cancelled = state.cancelled.lock().map_err(|e| e.to_string())?;
        *cancelled = false;
    }
    let workspace = download_workspace(Path::new(&opts.output_dir))
        .map_err(|e| format!("Geçici indirme klasörü oluşturulamadı: {e}"))?;

    let ytdlp = ensure_ytdlp_available().await;
    let ffmpeg = ensure_ffmpeg_available().await;

    let mut args: Vec<String> = vec![
        "--newline".into(),
        "--progress".into(),
        "--progress-template".into(),
        "download:%(progress._percent_str)s|%(progress._speed_str)s|%(progress.eta)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s".into(),
        "--no-playlist".into(),
        "--windows-filenames".into(),
        "--no-warnings".into(),
        "--encoding".into(),
        "utf-8".into(),
        "--print".into(),
        "after_move:NOTLOAD_FINAL_FILE:%(filepath)s".into(),
        "-P".into(),
        opts.output_dir.clone(),
        "-P".into(),
        format!("temp:{}", workspace.path().display()),
    ];

    if Path::new(&ffmpeg).is_absolute() {
        if let Some(parent) = Path::new(&ffmpeg).parent() {
            args.push("--ffmpeg-location".into());
            args.push(parent.to_string_lossy().to_string());
        }
    }

    let is_audio = opts.mode == "audio";
    let force_fps = opts.force_fps.unwrap_or(false);
    let needs_scale = opts.needs_scale.unwrap_or(false);

    if is_audio {
        let audio_fmt = opts.audio_format.as_deref().unwrap_or("mp3");
        args.push("-x".into());
        args.push("--audio-format".into());
        args.push(audio_fmt.to_string());
        args.push("--audio-quality".into());
        args.push("0".into());
        args.push("--add-metadata".into());
        if audio_fmt == "mp3" || audio_fmt == "m4a" {
            args.push("--embed-thumbnail".into());
        }
    } else {
        let h = opts.target_height.unwrap_or(1080);
        let fps_filter = if !force_fps {
            opts.target_fps
                .map(|fps| format!("[fps<={}]", fps + 2))
                .unwrap_or_default()
        } else {
            String::new()
        };

        let selector = if needs_scale {
            "bestvideo+bestaudio[ext=m4a]/bestvideo+bestaudio/best".to_string()
        } else {
            format!(
                "bestvideo[height<={}]{}+bestaudio[ext=m4a]/bestvideo[height<={}]{}+bestaudio/best[height<={}]/bestvideo+bestaudio/best",
                h, fps_filter, h, fps_filter, h
            )
        };

        args.push("-f".into());
        args.push(selector);
        args.push("--merge-output-format".into());
        args.push("mp4".into());
        if !opts.cut_enabled && !force_fps && !needs_scale {
            args.push("--postprocessor-args".into());
            args.push("Merger:-c:v copy -c:a aac".into());
        }
    }

    if opts.cut_enabled {
        let start = opts.start_sec.unwrap_or(0.0).max(0.0);
        let end = opts.end_sec.unwrap_or(0.0).max(start + 1.0);
        args.push("--download-sections".into());
        args.push(format!("*{:.2}-{:.2}", start, end));
        args.push("--force-keyframes-at-cuts".into());
        let tag = format!(
            "[{}_{}]",
            format_filename_time(start),
            format_filename_time(end)
        );
        args.push("-o".into());
        args.push(format!("%(title)s {}.%(ext)s", tag));
    } else {
        args.push("-o".into());
        args.push("%(title)s.%(ext)s".into());
    }

    args.push(opts.url.clone());

    let mut child = hidden_tokio_command(&ytdlp)
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("İndirme başlatılamadı: {}", e))?;

    if let Some(pid) = child.id() {
        if let Ok(mut guard) = state.active_pid.lock() {
            *guard = Some(pid);
        }
    }

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let app_clone = app.clone();
    let cut_enabled = opts.cut_enabled;

    let stdout_task = tokio::spawn(async move {
        let mut final_file: Option<String> = None;
        let mut speed_samples: Vec<f64> = Vec::new();
        if let Some(out) = stdout {
            let mut reader = BufReader::new(out).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                let trimmed = line.trim();
                if let Some(path) = trimmed.strip_prefix("NOTLOAD_FINAL_FILE:") {
                    final_file = Some(path.trim().to_string());
                    continue;
                }
                if let Some(rest) = trimmed.strip_prefix("download:") {
                    let parts: Vec<&str> = rest.split('|').collect();
                    if parts.len() >= 6 {
                        let pct_str = parts[0].trim().trim_end_matches('%');
                        let percent = pct_str.parse::<f64>().unwrap_or(0.0).clamp(0.0, 100.0);
                        let speed_raw = parts[1].trim();
                        let eta_raw = parts[2].trim();
                        let downloaded_bytes = parts[3].trim().parse::<u64>().ok();
                        let total_bytes = parts[4]
                            .trim()
                            .parse::<u64>()
                            .ok()
                            .or_else(|| parts[5].trim().parse::<u64>().ok());

                        let speed_bps = parse_speed_bytes_per_sec(speed_raw);
                        if let Some(bps) = speed_bps {
                            speed_samples.push(bps / (1024.0 * 1024.0));
                        }

                        let eta_seconds = eta_raw
                            .parse::<f64>()
                            .ok()
                            .map(|v| v.max(0.0).ceil() as u64)
                            .or_else(|| {
                                match (downloaded_bytes, total_bytes, speed_bps) {
                                    (Some(dl), Some(tot), Some(bps)) if tot > dl && bps > 0.0 => {
                                        Some(((tot - dl) as f64 / bps).ceil() as u64)
                                    }
                                    _ => None,
                                }
                            });

                        let stage = if cut_enabled {
                            "Kesit indiriliyor...".to_string()
                        } else {
                            "İndiriliyor...".to_string()
                        };

                        let _ = app_clone.emit(
                            "download-progress",
                            DownloadProgressPayload {
                                percent,
                                speed: if speed_raw == "NA" || speed_raw.is_empty() {
                                    "—".to_string()
                                } else {
                                    speed_raw.to_string()
                                },
                                eta_seconds,
                                stage,
                            },
                        );
                    }
                    continue;
                }

                if trimmed.contains("[Merger]")
                    || trimmed.contains("[ExtractAudio]")
                    || trimmed.contains("[ModifyChapters]")
                    || trimmed.contains("[Fixup")
                {
                    let _ = app_clone.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            percent: 99.0,
                            speed: "—".to_string(),
                            eta_seconds: None,
                            stage: "İşleniyor / Birleştiriliyor...".to_string(),
                        },
                    );
                }
            }
        }
        (final_file, speed_samples)
    });

    let stderr_task = tokio::spawn(async move {
        let mut collected = String::new();
        if let Some(err) = stderr {
            let mut reader = BufReader::new(err).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                collected.push_str(&line);
                collected.push('\n');
            }
        }
        collected
    });

    let status = child.wait().await;
    let (final_file, speed_samples) = stdout_task.await.unwrap_or((None, Vec::new()));
    let stderr_text = stderr_task.await.unwrap_or_default();

    if let Ok(mut guard) = state.active_pid.lock() {
        *guard = None;
    }

    let was_cancelled = state.cancelled.lock().map(|g| *g).unwrap_or(false);
    if was_cancelled {
        return Err("İndirme kullanıcı tarafından iptal edildi.".to_string());
    }

    match status {
        Ok(s) if s.success() => {
            let path = final_file.unwrap_or_else(|| opts.output_dir.clone());

            if !is_audio && (needs_scale || force_fps) && Path::new(&path).is_file() {
                let _ = app.emit(
                    "download-progress",
                    DownloadProgressPayload {
                        percent: 99.5,
                        speed: "—".to_string(),
                        eta_seconds: None,
                        stage: "İşleniyor / Birleştiriliyor...".to_string(),
                    },
                );
                postprocess_video_with_ffmpeg(
                    &ffmpeg,
                    &path,
                    if needs_scale { opts.target_height } else { None },
                    if force_fps { opts.target_fps } else { None },
                    state,
                )
                .await?;
            }

            let file_size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            let elapsed_seconds = started_at.elapsed().as_secs().max(1);
            let avg_speed_mbps = if !speed_samples.is_empty() {
                Some(speed_samples.iter().sum::<f64>() / speed_samples.len() as f64)
            } else if file_size > 0 {
                Some((file_size as f64 / (1024.0 * 1024.0)) / elapsed_seconds as f64)
            } else {
                None
            };

            Ok(DownloadResult {
                file_path: path,
                file_size,
                elapsed_seconds,
                avg_speed_mbps,
            })
        }
        Ok(_) => Err(translate_ytdlp_error(&stderr_text)),
        Err(e) => Err(format!("İndirme süreci beklenmedik şekilde sonlandı: {}", e)),
    }
}

pub fn cancel_active_download(state: &AppState) -> Result<(), String> {
    if let Ok(mut cancelled) = state.cancelled.lock() {
        *cancelled = true;
    }
    let pid_opt = state.active_pid.lock().map_err(|e| e.to_string())?.take();
    if let Some(pid) = pid_opt {
        #[cfg(target_os = "windows")]
        {
            let _ = hidden_std_command("taskkill")
                .args(["/F", "/T", "/PID", &pid.to_string()])
                .output();
        }
        #[cfg(not(target_os = "windows"))]
        {
            // The tool was started as the leader of its own process group: "-<pid>" kills the
            // whole group (yt-dlp, its PyInstaller child and ffmpeg), then the pid itself to be sure.
            let _ = hidden_std_command("kill")
                .args(["-9", "--", &format!("-{}", pid)])
                .output();
            let _ = hidden_std_command("kill")
                .args(["-9", &pid.to_string()])
                .output();
        }
    }
    Ok(())
}

pub async fn update_ytdlp_engine() -> Result<String, String> {
    let ytdlp = ensure_ytdlp_available().await;
    let output = hidden_tokio_command(&ytdlp)
        .arg("-U")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .await
        .map_err(|e| format!("yt-dlp güncellenemedi: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr).to_lowercase();

    if combined.contains("is up to date") || combined.contains("up-to-date") {
        Ok("Motor zaten en güncel sürümde.".to_string())
    } else if combined.contains("updated yt-dlp") {
        Ok("yt-dlp motoru başarıyla güncellendi!".to_string())
    } else if !output.status.success() {
        if combined.contains("permission") || combined.contains("access is denied") {
            Err("Güncelleme için yönetici izni gerekebilir veya winget ile güncelleyin.".to_string())
        } else {
            Err(format!(
                "Güncelleme başarısız: {}",
                if stderr.is_empty() { stdout } else { stderr }
            ))
        }
    } else {
        Ok("Motor güncelleme kontrolü tamamlandı.".to_string())
    }
}
