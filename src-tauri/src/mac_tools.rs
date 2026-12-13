use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

// Only yt-dlp supports in-app updates. Never let a stale Application Support
// copy shadow FFmpeg or a newer bundled downloader.
pub fn select_helper(bundled: &Path, local: &Path) -> PathBuf {
    if bundled.file_name().and_then(|s| s.to_str()) == Some("yt-dlp") {
        if let (Ok(local_time), Ok(bundle_time)) = (
            local.metadata().and_then(|m| m.modified()),
            bundled.metadata().and_then(|m| m.modified()),
        ) {
            if local_time > bundle_time && version_works(local) {
                return local.to_owned();
            }
        }
    }
    bundled.to_owned()
}

pub fn version_works(path: &Path) -> bool {
    Command::new(path)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn broken_update_does_not_shadow_bundled_helper() {
        let dir = std::env::temp_dir().join(format!("notload-test-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let bundled = dir.join("yt-dlp");
        let local = dir.join("cached");
        std::fs::write(&bundled, b"bundle").unwrap();
        std::fs::write(&local, b"truncated").unwrap();
        let newer = std::time::SystemTime::now() + std::time::Duration::from_secs(10);
        std::fs::File::open(&local)
            .unwrap()
            .set_modified(newer)
            .unwrap();
        assert_eq!(select_helper(&bundled, &local), bundled);
        std::fs::copy("/usr/bin/true", &local).unwrap();
        std::fs::File::open(&local)
            .unwrap()
            .set_modified(newer)
            .unwrap();
        assert_eq!(select_helper(&bundled, &local), local);
        let ffmpeg = dir.join("ffmpeg");
        std::fs::write(&ffmpeg, b"bundle").unwrap();
        assert_eq!(select_helper(&ffmpeg, &local), ffmpeg);
        for file in [bundled, local, ffmpeg] {
            std::fs::remove_file(file).unwrap();
        }
        std::fs::remove_dir(dir).unwrap();
    }
}
