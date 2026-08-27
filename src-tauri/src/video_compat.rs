//! Make local videos playable in WebView2 / Chromium (same idea as VLC’s built-in codecs).
//!
//! Windows often plays HEVC as audio-only unless a codec pack is installed. Our preview uses
//! `<video>` via convertFileSrc, so we transcode unsupported streams to H.264 + AAC.

use serde::Serialize;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

use crate::export::{ffmpeg_fail_message, ffmpeg_path_arg, find_ffmpeg};

static COMPAT_CANCEL: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoCompatProgress {
	pub stage: String,
	pub message: String,
	pub percent: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnsureWebCompatibleResult {
	/// Path the studio should open (original or converted).
	pub path: String,
	pub converted: bool,
	/// Human-readable reason when `converted` is true.
	pub reason: Option<String>,
}

fn emit_progress(app: &AppHandle, stage: &str, message: &str, percent: u32) {
	let _ = app.emit(
		"video-compat-progress",
		VideoCompatProgress {
			stage: stage.into(),
			message: message.into(),
			percent: percent.min(100),
		},
	);
}

fn compat_work_dir(app: &AppHandle) -> Result<PathBuf, String> {
	let dir = app
		.path()
		.temp_dir()
		.map_err(|e| format!("Could not resolve temp dir: {e}"))?
		.join("professor-dubbed-pro-compat");
	fs::create_dir_all(&dir).map_err(|e| format!("Could not create compat temp dir: {e}"))?;
	Ok(dir)
}

fn probe_ffmpeg_log(ffmpeg: &Path, video: &Path) -> String {
	let output = Command::new(ffmpeg)
		.args(["-hide_banner", "-i", &ffmpeg_path_arg(video)])
		.output()
		.ok();
	output
		.map(|o| String::from_utf8_lossy(&o.stderr).into_owned())
		.unwrap_or_default()
}

fn is_attached_pic_line(line: &str) -> bool {
	let lower = line.to_lowercase();
	lower.contains("attached pic")
		|| (lower.contains("mjpeg") && lower.contains("attached"))
}

/// True when the primary video stream is unlikely to decode in Windows WebView2.
fn needs_web_compat_transcode(ffmpeg_log: &str) -> Option<&'static str> {
	for line in ffmpeg_log.lines() {
		if !line.contains("Video:") {
			continue;
		}
		if is_attached_pic_line(line) {
			continue;
		}
		let lower = line.to_lowercase();

		// Already browser-friendly.
		if lower.contains("h264")
			|| lower.contains("avc1")
			|| lower.contains(" avc ")
			|| lower.contains("vp8")
			|| lower.contains("vp9")
			|| lower.contains("av01")
			|| lower.contains("av1")
		{
			return None;
		}

		if lower.contains("hevc")
			|| lower.contains("h265")
			|| lower.contains("hvc1")
			|| lower.contains("hev1")
		{
			return Some("HEVC/H.265 (Windows/WebView often plays audio only — converting to H.264)");
		}
		if lower.contains("mpeg4") || lower.contains("mpeg-4") || lower.contains("xvid") {
			return Some("MPEG-4 Part 2 (converting to H.264 for preview)");
		}
		if lower.contains("mpeg2") || lower.contains("mpeg-2") {
			return Some("MPEG-2 (converting to H.264 for preview)");
		}
		if lower.contains("wmv") || lower.contains("vc1") || lower.contains("msmpeg") {
			return Some("Windows Media codec (converting to H.264 for preview)");
		}
		if lower.contains("prores") || lower.contains("dnx") || lower.contains("cfhd") {
			return Some("Edit codec (converting to H.264 for preview)");
		}
		if lower.contains("dvvideo") || lower.contains("flv") || lower.contains("rv40") {
			return Some("Legacy video codec (converting to H.264 for preview)");
		}

		return Some("Unsupported video codec for built-in preview (converting to H.264)");
	}

	None
}

fn cache_token(video: &Path) -> String {
	let meta = fs::metadata(video).ok();
	let len = meta.as_ref().map(|m| m.len()).unwrap_or(0);
	let mtime = meta
		.and_then(|m| m.modified().ok())
		.and_then(|t| t.duration_since(UNIX_EPOCH).ok())
		.map(|d| d.as_secs())
		.unwrap_or(0);
	let name = video
		.file_stem()
		.and_then(|s| s.to_str())
		.unwrap_or("video");
	// Stable-ish key so reopening the same file reuses the convert.
	let path_bits: u64 = video
		.to_string_lossy()
		.bytes()
		.fold(0u64, |acc, b| acc.wrapping_mul(31).wrapping_add(b as u64));
	format!("{name}-{len}-{mtime}-{path_bits:x}")
}

fn ensure_blocking(
	app: &AppHandle,
	video_path: String,
) -> Result<EnsureWebCompatibleResult, String> {
	COMPAT_CANCEL.store(false, Ordering::SeqCst);
	let video = PathBuf::from(video_path.trim());
	if !video.is_file() {
		return Err(format!("Video not found:\n{}", video.display()));
	}

	let ffmpeg = find_ffmpeg(app)?;
	emit_progress(app, "probe", "Checking video codecs…", 8);
	let log = probe_ffmpeg_log(&ffmpeg, &video);
	let Some(reason) = needs_web_compat_transcode(&log) else {
		emit_progress(app, "done", "Video is preview-ready", 100);
		return Ok(EnsureWebCompatibleResult {
			path: video.to_string_lossy().into_owned(),
			converted: false,
			reason: None,
		});
	};

	let dir = compat_work_dir(app)?;
	let out = dir.join(format!("{}-web.mp4", cache_token(&video)));
	if out.is_file() {
		emit_progress(app, "done", "Using cached H.264 preview", 100);
		return Ok(EnsureWebCompatibleResult {
			path: out.to_string_lossy().into_owned(),
			converted: true,
			reason: Some(format!("{reason} (cached)")),
		});
	}

	if COMPAT_CANCEL.load(Ordering::SeqCst) {
		return Err("Cancelled.".into());
	}

	emit_progress(app, "encode", reason, 15);

	let stamp = SystemTime::now()
		.duration_since(UNIX_EPOCH)
		.map(|d| d.as_millis())
		.unwrap_or(0);
	let tmp = dir.join(format!("partial-{stamp}.mp4"));

	let mut child = Command::new(&ffmpeg)
		.args([
			"-hide_banner",
			"-y",
			"-i",
			&ffmpeg_path_arg(&video),
			"-map",
			"0:v:0",
			"-map",
			"0:a:0?",
			"-c:v",
			"libx264",
			"-preset",
			"veryfast",
			"-crf",
			"20",
			"-pix_fmt",
			"yuv420p",
			"-c:a",
			"aac",
			"-b:a",
			"160k",
			"-ac",
			"2",
			"-movflags",
			"+faststart",
			"-progress",
			"pipe:1",
			"-nostats",
			&ffmpeg_path_arg(&tmp),
		])
		.stdout(Stdio::piped())
		.stderr(Stdio::piped())
		.spawn()
		.map_err(|e| format!("Failed to start FFmpeg: {e}"))?;

	let stdout = child.stdout.take();
	let stderr = child.stderr.take();
	let app_progress = app.clone();
	let progress_thread = std::thread::spawn(move || {
		let Some(stdout) = stdout else { return };
		let reader = BufReader::new(stdout);
		let mut last_pct = 15u32;
		for line in reader.lines().flatten() {
			if COMPAT_CANCEL.load(Ordering::SeqCst) {
				break;
			}
			if let Some(rest) = line.strip_prefix("out_time_ms=") {
				if let Ok(us) = rest.trim().parse::<u64>() {
					let pct = (15 + ((us / 1_000_000) % 80) as u32).min(92);
					if pct != last_pct {
						last_pct = pct;
						emit_progress(&app_progress, "encode", "Converting for preview…", pct);
					}
				}
			} else if line.starts_with("progress=end") {
				emit_progress(&app_progress, "encode", "Finishing…", 95);
			}
		}
	});

	let err_buf = std::sync::Mutex::new(String::new());
	let err_buf_thread = std::sync::Arc::new(err_buf);
	let err_writer = std::sync::Arc::clone(&err_buf_thread);
	let stderr_thread = std::thread::spawn(move || {
		let Some(stderr) = stderr else { return };
		let reader = BufReader::new(stderr);
		for line in reader.lines().flatten() {
			if let Ok(mut acc) = err_writer.lock() {
				if acc.len() < 12_000 {
					acc.push_str(&line);
					acc.push('\n');
				}
			}
		}
	});

	loop {
		if COMPAT_CANCEL.load(Ordering::SeqCst) {
			let _ = child.kill();
			let _ = progress_thread.join();
			let _ = stderr_thread.join();
			let _ = fs::remove_file(&tmp);
			return Err("Cancelled.".into());
		}
		match child.try_wait() {
			Ok(Some(_)) => break,
			Ok(None) => std::thread::sleep(std::time::Duration::from_millis(120)),
			Err(e) => {
				let _ = child.kill();
				let _ = progress_thread.join();
				let _ = stderr_thread.join();
				return Err(format!("FFmpeg process error: {e}"));
			}
		}
	}

	let status = child
		.wait()
		.map_err(|e| format!("FFmpeg wait failed: {e}"))?;
	let _ = progress_thread.join();
	let _ = stderr_thread.join();

	if !status.success() {
		let err_tail = err_buf_thread
			.lock()
			.map(|b| b.clone())
			.unwrap_or_default();
		let fake = std::process::Output {
			status,
			stdout: Vec::new(),
			stderr: err_tail.into_bytes(),
		};
		let _ = fs::remove_file(&tmp);
		return Err(ffmpeg_fail_message(&fake));
	}

	if !tmp.is_file() {
		return Err("FFmpeg finished but produced no output file.".into());
	}

	fs::rename(&tmp, &out).or_else(|_| {
		fs::copy(&tmp, &out)
			.map(|_| {
				let _ = fs::remove_file(&tmp);
			})
			.map_err(|e| format!("Could not save converted video: {e}"))
	})?;

	emit_progress(app, "done", "Preview-ready H.264 ready", 100);
	Ok(EnsureWebCompatibleResult {
		path: out.to_string_lossy().into_owned(),
		converted: true,
		reason: Some(reason.to_string()),
	})
}

#[tauri::command]
pub async fn ensure_web_compatible_video(
	app: AppHandle,
	path: String,
) -> Result<EnsureWebCompatibleResult, String> {
	tauri::async_runtime::spawn_blocking(move || ensure_blocking(&app, path))
		.await
		.map_err(|e| format!("Compat task failed: {e}"))?
}

#[tauri::command]
pub fn cancel_video_compat() {
	COMPAT_CANCEL.store(true, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
	use super::needs_web_compat_transcode;

	#[test]
	fn detects_hevc_hvc1() {
		let log = r#"
  Stream #0:0: Audio: aac (HE-AACv2)
  Stream #0:1: Video: hevc (Main) (hvc1 / 0x31637668), yuv420p, 720x960
"#;
		assert!(needs_web_compat_transcode(log).unwrap().contains("HEVC"));
	}

	#[test]
	fn accepts_h264() {
		let log = r#"
  Stream #0:0: Video: h264 (High) (avc1 / 0x31637661), yuv420p, 1280x720
  Stream #0:1: Audio: aac (LC)
"#;
		assert!(needs_web_compat_transcode(log).is_none());
	}
}
