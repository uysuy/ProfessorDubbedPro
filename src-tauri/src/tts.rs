//! Edge-TTS (Microsoft Edge Read Aloud) synthesis via `msedge-tts`.
//! Writes one MP3 per request under the app data `tts/` folder.

use msedge_tts::tts::client::connect;
use msedge_tts::tts::SpeechConfig;
use msedge_tts::voice::get_voices_list;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use crate::export::{ffmpeg_fail_message, ffmpeg_path_arg, find_ffmpeg};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SynthesizeSpeechArgs {
	/// Plain text to speak (Khmer or English).
	pub text: String,
	/// Edge short voice name, e.g. `km-KH-SreymomNeural`.
	pub voice: String,
	/// Cue id — used in the output filename.
	pub cue_id: String,
	/// Pitch offset in Hz (Edge SSML). Typical range ~-50..+50.
	#[serde(default)]
	pub pitch_hz: i32,
	/// Rate percent offset (Edge SSML), e.g. -20 = slower.
	#[serde(default)]
	pub rate_percent: i32,
	/// Volume percent offset (Edge SSML).
	#[serde(default)]
	pub volume_percent: i32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SynthesizeSpeechResult {
	pub file_path: String,
	pub voice: String,
	pub byte_length: usize,
	pub engine: String,
	/// Measured / estimated MP3 duration in milliseconds.
	pub duration_ms: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListEdgeVoicesArgs {
	/// Locale prefix filter, e.g. `km` or `km-KH`. Empty = all voices.
	#[serde(default)]
	pub locale_prefix: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EdgeVoiceInfo {
	pub short_name: String,
	pub name: String,
	pub friendly_name: String,
	pub gender: String,
	pub locale: String,
	pub status: String,
}

fn escape_xml(text: &str) -> String {
	let mut out = String::with_capacity(text.len());
	for ch in text.chars() {
		match ch {
			'&' => out.push_str("&amp;"),
			'<' => out.push_str("&lt;"),
			'>' => out.push_str("&gt;"),
			'"' => out.push_str("&quot;"),
			'\'' => out.push_str("&apos;"),
			c => out.push(c),
		}
	}
	out
}

fn sanitize_filename(id: &str) -> String {
	id.chars()
		.map(|c| {
			if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
				c
			} else {
				'_'
			}
		})
		.collect()
}

fn tts_dir(app: &AppHandle) -> Result<PathBuf, String> {
	let dir = app
		.path()
		.app_data_dir()
		.map_err(|e| format!("Could not resolve app data dir: {e}"))?
		.join("tts");
	fs::create_dir_all(&dir).map_err(|e| format!("Could not create TTS folder: {e}"))?;
	Ok(dir)
}

fn map_network_error(err: &str) -> String {
	let lower = err.to_lowercase();
	if lower.contains("failed to lookup")
		|| lower.contains("dns")
		|| lower.contains("no such host")
		|| lower.contains("network is unreachable")
		|| lower.contains("timed out")
		|| lower.contains("connection refused")
		|| lower.contains("os error 10060")
		|| lower.contains("os error 11001")
		|| lower.contains("os error 10054")
	{
		return "No internet connection (Edge-TTS requires online access).".to_string();
	}
	if lower.contains("403") || lower.contains("forbidden") {
		return "Edge-TTS was rejected by the server. Check that this computer's date and time are correct, then try again.".to_string();
	}
	format!("Edge-TTS failed: {err}")
}

fn is_retryable_edge_error(err: &str) -> bool {
	let lower = err.to_lowercase();
	lower.contains("403")
		|| lower.contains("forbidden")
		|| lower.contains("timed out")
		|| lower.contains("timeout")
		|| lower.contains("connection reset")
		|| lower.contains("connection closed")
		|| lower.contains("broken pipe")
		|| lower.contains("os error 10054")
		|| lower.contains("unexpected eof")
}

/// Connect and synthesize, retrying short-lived handshake / network failures.
fn synthesize_edge_audio(text: &str, config: &SpeechConfig) -> Result<Vec<u8>, String> {
	const MAX_ATTEMPTS: u32 = 3;
	let mut last_error = String::new();

	for attempt in 1..=MAX_ATTEMPTS {
		match connect() {
			Ok(mut client) => match client.synthesize(text, config) {
				Ok(audio) => return Ok(audio.audio_bytes),
				Err(err) => last_error = err.to_string(),
			},
			Err(err) => last_error = err.to_string(),
		}

		if attempt < MAX_ATTEMPTS && is_retryable_edge_error(&last_error) {
			thread::sleep(Duration::from_millis(500 * u64::from(attempt)));
			continue;
		}
		break;
	}

	Err(map_network_error(&last_error))
}

fn contains_khmer(text: &str) -> bool {
	text.chars().any(|c| {
		let u = c as u32;
		(0x1780..=0x17FF).contains(&u) || (0x19E0..=0x19FF).contains(&u)
	})
}

fn is_khmer_voice(voice: &str) -> bool {
	let lower = voice.to_ascii_lowercase();
	lower.contains("km-kh") || lower.contains("sreymom") || lower.contains("piseth")
}

/// Prefer the full Microsoft voice `Name` (what SpeechConfig::from uses).
fn resolve_voice_name(requested: &str) -> String {
	let needle = requested.trim();
	if needle.is_empty() {
		return needle.to_string();
	}
	if needle.starts_with("Microsoft ") {
		return needle.to_string();
	}
	match get_voices_list() {
		Ok(voices) => voices
			.into_iter()
			.find(|v| v.short_name.as_deref() == Some(needle) || v.name == needle)
			.map(|v| v.name)
			.unwrap_or_else(|| needle.to_string()),
		Err(_) => needle.to_string(),
	}
}

#[allow(dead_code)]
fn contains_cjk(text: &str) -> bool {
	text.chars().any(|c| {
		let u = c as u32;
		(0x4E00..=0x9FFF).contains(&u) // CJK Unified
			|| (0x3400..=0x4DBF).contains(&u)
			|| (0xF900..=0xFAFF).contains(&u)
	})
}

fn empty_audio_message(text: &str, voice: &str) -> String {
	if contains_khmer(text) && !is_khmer_voice(voice) {
		return "Edge-TTS returned empty audio: Khmer text needs a Khmer voice (Sreymom / Piseth). Set target language to Khmer.".to_string();
	}
	if is_khmer_voice(voice) && !contains_khmer(text) {
		return "Edge-TTS returned empty/blank audio: this cue has no Khmer text. Paste your Khmer script or Translate first (Chinese on a Khmer voice is silent).".to_string();
	}
	if contains_khmer(text) {
		return "Edge-TTS returned empty audio for this Khmer text. Try again in a moment.".to_string();
	}
	format!(
		"Edge-TTS returned empty audio for voice `{voice}`. Check that text language matches the voice."
	)
}

fn display_name_from_short(short: &str) -> String {
	// km-KH-SreymomNeural → Sreymom
	let parts: Vec<&str> = short.split('-').collect();
	if parts.len() >= 3 {
		let mut name = parts[2..].join("-");
		if let Some(stripped) = name.strip_suffix("Neural") {
			name = stripped.to_string();
		} else if let Some(stripped) = name.strip_suffix("Standard") {
			name = stripped.to_string();
		}
		if !name.is_empty() {
			return name;
		}
	}
	short.to_string()
}

fn list_edge_voices_blocking(args: ListEdgeVoicesArgs) -> Result<Vec<EdgeVoiceInfo>, String> {
	let voices = get_voices_list().map_err(|e| map_network_error(&e.to_string()))?;
	let prefix = args.locale_prefix.trim().to_ascii_lowercase();

	let mut out: Vec<EdgeVoiceInfo> = voices
		.into_iter()
		.filter_map(|v| {
			let short = v.short_name.as_deref()?.trim();
			if short.is_empty() {
				return None;
			}
			let locale = v.locale.as_deref().unwrap_or("").trim();
			if !prefix.is_empty() {
				let loc = locale.to_ascii_lowercase();
				let short_l = short.to_ascii_lowercase();
				if !loc.starts_with(&prefix) && !short_l.starts_with(&prefix) {
					return None;
				}
			}
			let friendly = v
				.friendly_name
				.as_deref()
				.map(str::trim)
				.filter(|s| !s.is_empty())
				.unwrap_or("")
				.to_string();
			Some(EdgeVoiceInfo {
				short_name: short.to_string(),
				name: display_name_from_short(short),
				friendly_name: if friendly.is_empty() {
					v.name.clone()
				} else {
					friendly
				},
				gender: v.gender.unwrap_or_else(|| "Neutral".to_string()),
				locale: if locale.is_empty() {
					short
						.split('-')
						.take(2)
						.collect::<Vec<_>>()
						.join("-")
				} else {
					locale.to_string()
				},
				status: v.status.unwrap_or_else(|| "Unknown".to_string()),
			})
		})
		.collect();

	out.sort_by(|a, b| {
		a.locale
			.cmp(&b.locale)
			.then_with(|| a.gender.cmp(&b.gender))
			.then_with(|| a.name.cmp(&b.name))
	});
	Ok(out)
}

fn synthesize_blocking(
	app: &AppHandle,
	args: SynthesizeSpeechArgs,
) -> Result<SynthesizeSpeechResult, String> {
	let text = args.text.trim();
	if text.is_empty() {
		return Err("Subtitle text is empty — nothing to speak.".to_string());
	}
	let voice_requested = args.voice.trim();
	if voice_requested.is_empty() {
		return Err("No Edge-TTS voice selected.".to_string());
	}

	// English Neural voices return 0 bytes for Khmer script — refuse early with a clear error.
	if contains_khmer(text) && !is_khmer_voice(voice_requested) {
		return Err(empty_audio_message(text, voice_requested));
	}
	// Khmer voices often emit silent/blank audio for Chinese (or non-Khmer) cues.
	if is_khmer_voice(voice_requested) && !contains_khmer(text) {
		return Err(empty_audio_message(text, voice_requested));
	}

	let voice_name = resolve_voice_name(voice_requested);
	let safe_text = escape_xml(text);
	let config = SpeechConfig {
		voice_name: voice_name.clone(),
		audio_format: "audio-24khz-48kbitrate-mono-mp3".to_string(),
		pitch: args.pitch_hz.clamp(-100, 100),
		rate: args.rate_percent.clamp(-50, 100),
		volume: args.volume_percent.clamp(-50, 50),
	};

	let bytes = synthesize_edge_audio(&safe_text, &config)?;
	// Tiny payloads are effectively silent (headers only / near-empty frames).
	if bytes.len() < 512 {
		return Err(empty_audio_message(text, &voice_name));
	}

	let dir = tts_dir(app)?;
	let file_name = format!(
		"{}_{}.mp3",
		sanitize_filename(&args.cue_id),
		uuid::Uuid::new_v4().simple()
	);
	let path = dir.join(file_name);
	fs::write(&path, &bytes).map_err(|e| format!("Could not write TTS file: {e}"))?;

	let duration_ms = probe_mp3_duration_ms(app, &path)
		.unwrap_or_else(|| estimate_mp3_duration_ms(bytes.len()));

	Ok(SynthesizeSpeechResult {
		file_path: path.to_string_lossy().to_string(),
		voice: voice_requested.to_string(),
		byte_length: bytes.len(),
		engine: "edge-tts".to_string(),
		duration_ms,
	})
}

/// Edge config uses `audio-24khz-48kbitrate-mono-mp3` (≈48 kbps CBR).
fn estimate_mp3_duration_ms(byte_length: usize) -> u64 {
	let ms = (byte_length as u64)
		.saturating_mul(8)
		.saturating_mul(1000)
		/ 48_000;
	ms.max(200)
}

fn probe_mp3_duration_ms(app: &AppHandle, path: &std::path::Path) -> Option<u64> {
	let ffmpeg = crate::export::find_ffmpeg(app).ok()?;
	let output = std::process::Command::new(&ffmpeg)
		.args([
			"-hide_banner",
			"-i",
			&crate::export::ffmpeg_path_arg(path),
		])
		.output()
		.ok()?;
	let log = String::from_utf8_lossy(&output.stderr);
	for line in log.lines() {
		let line = line.trim();
		let Some(rest) = line.strip_prefix("Duration:") else {
			continue;
		};
		let token = rest.split(',').next()?.trim();
		let parts: Vec<&str> = token.split(':').collect();
		if parts.len() != 3 {
			continue;
		}
		let h: f64 = parts[0].parse().ok()?;
		let m: f64 = parts[1].parse().ok()?;
		let s: f64 = parts[2].parse().ok()?;
		let ms = ((h * 3600.0 + m * 60.0 + s) * 1000.0).round();
		if ms.is_finite() && ms > 0.0 {
			return Some(ms as u64);
		}
	}
	None
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SliceAudioArgs {
	/// Absolute path to the source TTS file (mp3 / wav / …).
	pub source_path: String,
	/// Cue id — used in the output filename.
	pub cue_id: String,
	/// Inclusive start of the keep range in the source file (ms).
	pub start_ms: u64,
	/// Exclusive end of the keep range in the source file (ms).
	pub end_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SliceAudioResult {
	pub file_path: String,
	pub duration_ms: u64,
}

fn slice_audio_blocking(app: &AppHandle, args: SliceAudioArgs) -> Result<SliceAudioResult, String> {
	let src = PathBuf::from(args.source_path.trim());
	if !src.is_file() {
		return Err(format!("Audio file not found: {}", src.display()));
	}
	if args.end_ms <= args.start_ms + 40 {
		return Err("Slice range too short.".to_string());
	}

	let ffmpeg = find_ffmpeg(app)?;
	let ext = src
		.extension()
		.and_then(|e| e.to_str())
		.unwrap_or("mp3")
		.to_ascii_lowercase();
	let out_ext = if matches!(ext.as_str(), "wav" | "mp3" | "m4a" | "aac" | "ogg" | "flac") {
		ext
	} else {
		"mp3".to_string()
	};

	let dir = tts_dir(app)?;
	let file_name = format!(
		"{}_slice_{}.{}",
		sanitize_filename(&args.cue_id),
		uuid::Uuid::new_v4().simple(),
		out_ext
	);
	let dest = dir.join(file_name);

	let start_s = args.start_ms as f64 / 1000.0;
	let dur_s = (args.end_ms - args.start_ms) as f64 / 1000.0;

	// Accurate cut: -ss after -i, then re-encode (copy is unreliable for short TTS).
	let mut args_cmd: Vec<String> = vec![
		"-hide_banner".into(),
		"-y".into(),
		"-i".into(),
		ffmpeg_path_arg(&src),
		"-ss".into(),
		format!("{start_s:.3}"),
		"-t".into(),
		format!("{dur_s:.3}"),
		"-vn".into(),
	];
	match out_ext.as_str() {
		"wav" => {
			args_cmd.extend([
				"-acodec".into(),
				"pcm_s16le".into(),
				"-ar".into(),
				"24000".into(),
				"-ac".into(),
				"1".into(),
			]);
		}
		"m4a" | "aac" => {
			args_cmd.extend(["-c:a".into(), "aac".into(), "-b:a".into(), "96k".into()]);
		}
		"ogg" => {
			args_cmd.extend(["-c:a".into(), "libvorbis".into(), "-q:a".into(), "4".into()]);
		}
		"flac" => {
			args_cmd.extend(["-c:a".into(), "flac".into()]);
		}
		_ => {
			// mp3 (Edge-TTS default) and unknown → lame
			args_cmd.extend([
				"-c:a".into(),
				"libmp3lame".into(),
				"-b:a".into(),
				"48k".into(),
				"-ar".into(),
				"24000".into(),
				"-ac".into(),
				"1".into(),
			]);
		}
	}
	args_cmd.push(ffmpeg_path_arg(&dest));

	let status = Command::new(&ffmpeg)
		.args(&args_cmd)
		.output()
		.map_err(|e| format!("FFmpeg slice failed to start: {e}"))?;
	if !status.status.success() {
		let _ = fs::remove_file(&dest);
		return Err(ffmpeg_fail_message(&status));
	}
	if !dest.is_file() {
		return Err("FFmpeg slice produced no output file.".to_string());
	}

	let duration_ms = probe_media_duration_ms(app, &dest)
		.unwrap_or(args.end_ms.saturating_sub(args.start_ms))
		.max(80);

	Ok(SliceAudioResult {
		file_path: dest.to_string_lossy().to_string(),
		duration_ms,
	})
}

fn probe_media_duration_ms(app: &AppHandle, path: &Path) -> Option<u64> {
	probe_mp3_duration_ms(app, path)
}

/// List Edge Read Aloud voices (optionally filtered by locale prefix, e.g. `km`).
#[tauri::command]
pub async fn list_edge_voices(args: ListEdgeVoicesArgs) -> Result<Vec<EdgeVoiceInfo>, String> {
	tauri::async_runtime::spawn_blocking(move || list_edge_voices_blocking(args))
		.await
		.map_err(|e| format!("Voice list task failed: {e}"))?
}

/// Generate one MP3 for a subtitle cue via Microsoft Edge Read Aloud.
#[tauri::command]
pub async fn synthesize_speech(
	app: AppHandle,
	args: SynthesizeSpeechArgs,
) -> Result<SynthesizeSpeechResult, String> {
	tauri::async_runtime::spawn_blocking(move || synthesize_blocking(&app, args))
		.await
		.map_err(|e| format!("TTS task failed: {e}"))?
}

/// Cut a region out of a TTS audio file (used when splitting subtitle + audio).
#[tauri::command]
pub async fn slice_audio(
	app: AppHandle,
	args: SliceAudioArgs,
) -> Result<SliceAudioResult, String> {
	tauri::async_runtime::spawn_blocking(move || slice_audio_blocking(&app, args))
		.await
		.map_err(|e| format!("Audio slice task failed: {e}"))?
}
