use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

use crate::state::AppState;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FormatOption {
    pub id: String,
    pub height: u32,
    pub fps: Option<u32>,
    pub label: String,
    pub quality_badge: String,
    pub codec: String,
    pub ext: String,
    pub filesize: Option<u64>,
    pub has_audio: bool,
    pub is_best: bool,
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
    pub formats: Vec<FormatOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadOptions {
    pub url: String,
    pub mode: String, 
    pub format_id: Option<String>,
    pub has_audio: Option<bool>,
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
    pub eta: String,
    pub stage: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadResult {
    pub file_path: String,
    pub file_size: u64,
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
    ext: Option<String>,
    vcodec: Option<String>,
    acodec: Option<String>,
    height: Option<u32>,
    fps: Option<f64>,
    tbr: Option<f64>,
    filesize: Option<u64>,
    filesize_approx: Option<u64>,
}

pub fn hidden_tokio_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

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

pub fn resolve_binary(name: &str) -> String {
    if let Some(bin_dir) = local_bin_dir() {
        let exe_name = if cfg!(target_os = "windows") {
            format!("{}.exe", name)
        } else {
            name.to_string()
        };
        let local_path = bin_dir.join(exe_name);
        if local_path.exists() {
            return local_path.to_string_lossy().to_string();
        }
    }
    name.to_string()
}

fn friendly_codec_name(vcodec: &str) -> String {
    let lower = vcodec.to_lowercase();
    if lower.starts_with("avc1") || lower.contains("h264") {
        "H.264 / MP4".to_string()
    } else if lower.starts_with("av01") || lower.contains("av1") {
        "AV1".to_string()
    } else if lower.starts_with("vp9") || lower.starts_with("vp09") {
        "VP9".to_string()
    } else if lower.starts_with("hev1") || lower.starts_with("hvc1") || lower.contains("hevc") {
        "HEVC".to_string()
    } else if lower != "none" && !lower.is_empty() {
        vcodec.split('.').next().unwrap_or(vcodec).to_uppercase()
    } else {
        "MP4".to_string()
    }
}

fn resolution_label(height: u32) -> String {
    match height {
        h if h >= 2160 => "4K".to_string(),
        h if h >= 1440 => "2K".to_string(),
        _ => format!("{}p", height),
    }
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

    let ytdlp = resolve_binary("yt-dlp");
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

    struct Candidate<'a> {
        fmt: &'a YtDlpRawFormat,
        score: f64,
        has_audio: bool,
        size: Option<u64>,
    }

    let mut groups: HashMap<(u32, Option<u32>), Candidate> = HashMap::new();

    for fmt in &raw_formats {
        let vcodec = fmt.vcodec.as_deref().unwrap_or("none");
        if vcodec == "none" || vcodec.is_empty() {
            continue;
        }
        let height = match fmt.height {
            Some(h) if h > 0 => h,
            _ => continue,
        };
        let format_id = match &fmt.format_id {
            Some(id) if !id.is_empty() => id,
            _ => continue,
        };
        let _ = format_id;

        let fps_opt = fmt.fps.and_then(|f| {
            if f > 1.0 {
                Some(f.round() as u32)
            } else {
                None
            }
        });

        let acodec = fmt.acodec.as_deref().unwrap_or("none");
        let has_audio = acodec != "none" && !acodec.is_empty();

        let ext = fmt.ext.as_deref().unwrap_or("");
        let is_mp4_h264 =
            ext == "mp4" && (vcodec.starts_with("avc1") || vcodec.to_lowercase().contains("h264"));
        let compat_bonus = if is_mp4_h264 {
            10000.0
        } else if ext == "mp4" {
            5000.0
        } else {
            0.0
        };
        let score = compat_bonus + fmt.tbr.unwrap_or(0.0);

        let raw_size = fmt.filesize.or(fmt.filesize_approx);
        let est_size = raw_size.map(|s| {
            if has_audio {
                s
            } else {
                s + best_audio_size
            }
        });

        let key = (height, fps_opt);
        let replace = match groups.get(&key) {
            None => true,
            Some(existing) => score > existing.score,
        };
        if replace {
            groups.insert(
                key,
                Candidate {
                    fmt,
                    score,
                    has_audio,
                    size: est_size,
                },
            );
        }
    }

    let mut options: Vec<FormatOption> = groups
        .into_iter()
        .map(|((height, fps_opt), cand)| {
            let res = resolution_label(height);
            let label = match fps_opt {
                Some(fps) if fps > 0 => format!("{} • {} FPS", res, fps),
                _ => res.clone(),
            };
            let vcodec = cand.fmt.vcodec.as_deref().unwrap_or("");
            FormatOption {
                id: cand.fmt.format_id.clone().unwrap_or_default(),
                height,
                fps: fps_opt,
                label,
                quality_badge: res,
                codec: friendly_codec_name(vcodec),
                ext: cand.fmt.ext.clone().unwrap_or_else(|| "mp4".to_string()),
                filesize: cand.size,
                has_audio: cand.has_audio,
                is_best: false,
            }
        })
        .collect();

    options.sort_by(|a, b| {
        b.height
            .cmp(&a.height)
            .then_with(|| b.fps.unwrap_or(0).cmp(&a.fps.unwrap_or(0)))
    });

    if let Some(first) = options.first_mut() {
        first.is_best = true;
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
        duration: raw.duration.unwrap_or(0.0),
        uploader,
        platform: normalize_platform(&platform_raw),
        formats: options,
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

fn cleanup_part_files(dir: &str) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if name.ends_with(".part") || name.ends_with(".ytdl") || name.contains(".part-Frag")
                {
                    let _ = std::fs::remove_file(&path);
                }
            }
        }
    }
}

pub async fn run_download(
    app: AppHandle,
    state: &AppState,
    opts: DownloadOptions,
) -> Result<DownloadResult, String> {
    {
        let mut cancelled = state.cancelled.lock().map_err(|e| e.to_string())?;
        *cancelled = false;
    }
    {
        let mut out_dir = state.active_output_dir.lock().map_err(|e| e.to_string())?;
        *out_dir = Some(opts.output_dir.clone());
    }

    let ytdlp = resolve_binary("yt-dlp");
    let ffmpeg = resolve_binary("ffmpeg");

    let mut args: Vec<String> = vec![
        "--newline".into(),
        "--progress".into(),
        "--progress-template".into(),
        "download:%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s".into(),
        "--no-playlist".into(),
        "--windows-filenames".into(),
        "--no-warnings".into(),
        "--encoding".into(),
        "utf-8".into(),
        "--print".into(),
        "after_move:NOTLOAD_FINAL_FILE:%(filepath)s".into(),
        "-P".into(),
        opts.output_dir.clone(),
    ];

    if Path::new(&ffmpeg).is_absolute() {
        if let Some(parent) = Path::new(&ffmpeg).parent() {
            args.push("--ffmpeg-location".into());
            args.push(parent.to_string_lossy().to_string());
        }
    }

    if opts.mode == "audio" {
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
        let fmt_id = opts.format_id.as_deref().unwrap_or("bestvideo");
        let has_audio = opts.has_audio.unwrap_or(false);
        let format_selector = if has_audio {
            format!("{}/best", fmt_id)
        } else {
            format!("{}+bestaudio[ext=m4a]/{}+bestaudio/best", fmt_id, fmt_id)
        };
        args.push("-f".into());
        args.push(format_selector);
        args.push("--merge-output-format".into());
        args.push("mp4".into());
        if !opts.cut_enabled {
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
    let is_audio = opts.mode == "audio";

    let stdout_task = tokio::spawn(async move {
        let mut final_file: Option<String> = None;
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
                    if parts.len() >= 3 {
                        let pct_str = parts[0].trim().trim_end_matches('%');
                        let percent = pct_str.parse::<f64>().unwrap_or(0.0).clamp(0.0, 100.0);
                        let speed = parts[1].trim();
                        let eta = parts[2].trim();
                        let stage = if cut_enabled {
                            "Kesit indiriliyor ve işleniyor...".to_string()
                        } else {
                            "İndiriliyor...".to_string()
                        };
                        let _ = app_clone.emit(
                            "download-progress",
                            DownloadProgressPayload {
                                percent,
                                speed: if speed == "NA" || speed.is_empty() {
                                    "—".to_string()
                                } else {
                                    speed.to_string()
                                },
                                eta: if eta == "NA" || eta.is_empty() {
                                    "—".to_string()
                                } else {
                                    eta.to_string()
                                },
                                stage,
                            },
                        );
                    }
                    continue;
                }

                if trimmed.contains("[Merger]") {
                    let _ = app_clone.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            percent: 99.0,
                            speed: "—".to_string(),
                            eta: "00:01".to_string(),
                            stage: "FFmpeg ile birleştiriliyor...".to_string(),
                        },
                    );
                } else if trimmed.contains("[ExtractAudio]") {
                    let _ = app_clone.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            percent: 99.0,
                            speed: "—".to_string(),
                            eta: "00:01".to_string(),
                            stage: if is_audio {
                                "Ses formatına dönüştürülüyor...".to_string()
                            } else {
                                "FFmpeg ile işleniyor...".to_string()
                            },
                        },
                    );
                } else if trimmed.contains("[ModifyChapters]") || trimmed.contains("[Fixup") {
                    let _ = app_clone.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            percent: 99.5,
                            speed: "—".to_string(),
                            eta: "00:01".to_string(),
                            stage: "Dosya sonlandırılıyor...".to_string(),
                        },
                    );
                }
            }
        }
        final_file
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
    let final_file = stdout_task.await.unwrap_or(None);
    let stderr_text = stderr_task.await.unwrap_or_default();

    if let Ok(mut guard) = state.active_pid.lock() {
        *guard = None;
    }

    let was_cancelled = state.cancelled.lock().map(|g| *g).unwrap_or(false);
    if was_cancelled {
        cleanup_part_files(&opts.output_dir);
        return Err("İndirme kullanıcı tarafından iptal edildi.".to_string());
    }

    match status {
        Ok(s) if s.success() => {
            let path = final_file.unwrap_or_else(|| opts.output_dir.clone());
            let file_size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            Ok(DownloadResult {
                file_path: path,
                file_size,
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
            let _ = hidden_std_command("kill")
                .args(["-9", &pid.to_string()])
                .output();
        }
    }
    if let Ok(Some(dir)) = state.active_output_dir.lock().map(|g| g.clone()) {
        cleanup_part_files(&dir);
    }
    Ok(())
}

pub async fn update_ytdlp_engine() -> Result<String, String> {
    let ytdlp = resolve_binary("yt-dlp");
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
            Err(format!("Güncelleme başarısız: {}", if stderr.is_empty() { stdout } else { stderr }))
        }
    } else {
        Ok("Motor güncelleme kontrolü tamamlandı.".to_string())
    }
}
