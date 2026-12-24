<p align="center">
  <img src="docs/icon.png" alt="ProfessorDubbedPro" width="96" />
</p>

<h1 align="center">ProfessorDubbedPro</h1>

<p align="center">
  <strong>Free &amp; open-source desktop studio for Chinese / English → Khmer video dubbing</strong><br/>
  Extract · Translate · Edge TTS · Timeline · Export — on your machine
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22c55e?style=flat-square" alt="MIT" /></a>
  <img src="https://img.shields.io/badge/version-0.2.1-3b82f6?style=flat-square" alt="v0.2.1" />
  <img src="https://img.shields.io/badge/free%20for%20everyone-0ea5e9?style=flat-square" alt="Free" />
  <img src="https://img.shields.io/badge/platform-Windows-64748b?style=flat-square" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri%202%20%2B%20SvelteKit-38bdf8?style=flat-square" alt="Stack" />
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#studio-preview">Screenshots</a> ·
  <a href="#changelog">Changelog</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#contributing">Contribute</a>
</p>

![ProfessorDubbedPro banner](docs/banner.jpg)

---

Open a Chinese or English video, extract **spoken** dialogue, translate into natural Khmer, generate timed Edge-TTS voice, edit on a timeline, and export subtitles or subtitled video.

> Built for creators, teachers, and small studios in Cambodia — and anyone who needs ZH→KM dubs — without expensive cloud suites.  
> **Free for everyone.** Use it · share it · fork it · improve it.

---

## Why this exists

Chinese short video and training content is everywhere, but **Khmer dubbing tools** are scarce or locked behind SaaS quotas.

ProfessorDubbedPro keeps the core loop local:

1. **Listen** — spoken audio (not burned-in AI captions) → Chinese or English script  
2. **Translate** — spoken Khmer (Fast MT or High Quality LLM; Chinese slang glossary when the source is Chinese)  
3. **Speak** — Edge Khmer voices, gently fitted to cue timing  
4. **Ship** — edit · export SRT / soft subs / burn-in video  

---

## Studio preview

Real app UI — works on GitHub.com and the GitHub mobile app (images scale to your screen).

### Overview — preview, tools & subtitle table

![ProfessorDubbedPro studio overview](docs/studio-overview.png)

### Timeline — subtitles, TTS audio & original mix

![ProfessorDubbedPro timeline editor](docs/studio-timeline.png)

### Title Liver — live titles & lower thirds

Browse templates by category, edit properties in the right sidebar, preview on the program monitor, and burn the same graphic into export.

![ProfessorDubbedPro Title Liver](docs/title_Liver_Feature.png)

---

## Features

- **Extract Subs** — local ASR from the audio track (FunASR SenseVoice for Chinese · Whisper for English · Whisper.cpp fallback)
- **Import from Link** — paste a video / channel URL (yt-dlp); optional time range + softsubs / hardsub OCR; opens into the same studio timeline
- **Translate ZH / EN → KM** — Fast (Azure / Google) or High Quality (DeepSeek / Qwen / Gemini); Chinese slang glossary on the ZH path
- **Paste Khmer script** — one line per cue; extra lines create new cues (skips auto-translate)
- **Generate TTS** — Edge Read Aloud Khmer voices (default); optional **VoxCPM2** local engine for more natural KM (`pnpm voxcpm:setup`)
- **Detect Speakers + Lock voice** — neural diarization (Speaker 1…N + gender), then lock each actor to a Khmer VoxCPM preset sample so Generate stays consistent
- **Title Liver** — live titles / lower thirds (news, football, cinema packs); drag on preview; preview-matched burn-in on export
- **Tighten silent gaps** — packs TTS back-to-back (~0.1s breath); drops long Chinese ASR dead air
- **Tempo / Fit video to dub** — pitch-safe stretch or shorten so picture length matches Khmer TTS
- **Original Audio mixer** — mute / volume fader on the timeline (preview + export mix)
- **Studio** — timeline, preview, subtitle table, project save
- **Export** — `.srt`, soft-sub video, or burn-in with system/Khmer fonts (preview-matched wrap + position), Title Liver overlays, and TTS + original mix

> **v0.2.1** — Preview-matched Khmer burn-in wrap, subtitle styling, Fit video to dub both ways, optional VoxCPM2 TTS.  
> See [Changelog](#changelog).

---

## Changelog

### Unreleased

- **English → Khmer** — Source Language option (Chinese remains default): Extract English speech with Whisper, then Fast / High Quality translate into Khmer
- **Edge TTS** — restore online synthesis after Microsoft began rejecting the previous Read Aloud handshake
- **Import from Link** — separate dialog (File → Import from Link…): paste video/channel URL or search name → yt-dlp download into app cache → optional start/end trim → soft/auto subs or hardsub OCR → opens in the existing studio timeline (subtitles, arrangement, Title Liver unchanged)
- **Title Liver** — live title / lower-third templates (essentials, news, football, cinema), timeline track, right-sidebar properties, keyboard nudge/duplicate, and burned-in export that matches the studio graphic (PNG overlay)

### v0.2.1 — 2026-08-04

- **Khmer burn-in wrap** — export line breaks follow the studio preview (DOM/CSS measure → hard `\N`); no more character-count wrap that split syllables or diverged from preview
- **Subtitle style** — system font picker, outline/box look, size, outline thickness, max width (~96%), bottom-anchored Khmer under CN/EN hardsubs
- **Fit video to dub (both ways)** — stretch when Khmer is longer **or** speed up (pitch-safe) when the picture outlasts the dub; sync banner for either case
- **Preview overlay** — drag to move; handles for size / width; burn-in text tracks the visual playhead
- **Optional VoxCPM2 TTS** — local natural Khmer engine (`pnpm voxcpm:setup`); Edge TTS stays default (no GPU / no ~5GB download until you opt in)

### v0.2.0 — 2026-08-04

- **Export dubbed master** — mix Edge TTS with original audio (respect mute / gain); no more “subs only + untouched Chinese track”
- **Khmer burn-in** — bundled Noto Sans Khmer + ASS box style (matches preview); fixes broken shaping / dotted circles
- **TTS gap packing** — after Generate, cues pack tightly (~100 ms breath); **Tighten silent gaps** button for existing projects
- **Fit video to dub** — pitch-safe remaster stretches the picture when Khmer runs past the source length
- **Paste Script** — apply Khmer lines in cue order; create cues for leftover lines
- **Prosody** — session pitch / speed / volume stamped onto cues before Generate
- **Preview sync banner** — prompts Fit when TTS overhangs the video

### v0.1.0

- Initial open-source release: Extract → Translate → Edge TTS → edit → SRT / subtitled video

---

## Architecture

How the studio fits together (renders on GitHub web & mobile):

```mermaid
flowchart TB
  subgraph UI["Studio UI — SvelteKit"]
    V[Video preview]
    T[Subtitle table]
    TL[Timeline]
    S[Settings / voices]
  end

  subgraph Rust["Tauri 2 — Rust"]
    ASR[Extract Subs]
    TR[Translate]
    TTS[Edge TTS]
    EX[Export]
  end

  subgraph Side["Local sidecars"]
    FF[FFmpeg]
    FA[FunASR SenseVoice]
    WH[whisper.cpp]
  end

  subgraph Cloud["Optional cloud"]
    MT[Azure / Google]
    LLM[DeepSeek / Qwen / Gemini]
    EDGE[Edge Read Aloud]
  end

  V --> ASR
  ASR --> FA
  ASR --> WH
  ASR --> FF
  T --> TR
  TR --> MT
  TR --> LLM
  T --> TTS
  TTS --> EDGE
  TL --> EX
  EX --> FF
```

### Pipeline

```text
Video  →  Extract Subs  →  Translate  →  Generate TTS  →  Edit  →  Export
 ZH        (audio ASR)      ZH → KM       Edge Khmer      timeline  SRT / video
```

| Layer | Role |
|-------|------|
| **SvelteKit UI** | Preview, cue table, timeline, generate / export controls |
| **Tauri / Rust** | Orchestrates ASR, translate, TTS, FFmpeg export |
| **FunASR / Whisper** | Local Chinese speech → timed source cues |
| **Edge TTS** | Khmer speech MP3 per cue |
| **FFmpeg** | Audio extract + subtitled video export |

---

## Stack

| | |
|--|--|
| Desktop | **Tauri 2** (Rust) |
| UI | **SvelteKit 2** · Svelte 5 · TypeScript · Tailwind v4 · shadcn-svelte |
| Packages | **pnpm** |
| Chinese ASR | **FunASR / SenseVoice** *(recommended)* |
| Fallback ASR | **whisper.cpp** |
| Media | **FFmpeg** (auto-downloaded) |
| URL import | **yt-dlp** (`pnpm ytdlp:download`) |
| Hardsub OCR (optional) | **RapidOCR** (`pnpm ocr:setup`) |

---

## Requirements

| Tool | Notes |
|------|--------|
| Windows 10/11 (x64) | Primary target |
| Node.js 20+ | Tested with 22 |
| pnpm 10+ | `corepack enable` |
| Rust (stable) | [rustup](https://rustup.rs/) |
| WebView2 | Usually preinstalled |
| Python 3.10+ | Optional — for FunASR |
| Internet | Edge TTS · first model download · optional LLM keys |

---

## Quick start

```bash
# 1. Clone
git clone https://github.com/uysuy/ProfessorDubbedPro.git
cd ProfessorDubbedPro

# 2. Install
pnpm install

# 3. Sidecars (first run may take a few minutes)
pnpm ffmpeg:download
pnpm whisper:download
pnpm ytdlp:download

# 4. Recommended — Chinese ASR
pnpm funasr:setup

# Optional — burned-in hardsub OCR (Import from Link)
# pnpm ocr:setup

# 5. Launch desktop studio
pnpm tauri:dev
```

<details>
<summary><strong>First FunASR run</strong></summary>

<br/>

First **Extract Subs** may download SenseVoice / VAD weights from ModelScope (~hundreds of MB, then cached).

`pnpm funasr:setup` also installs **SpeechBrain ECAPA** for Detect Speakers. First detect may download ECAPA weights (~100MB from Hugging Face). After detect, open **Voice → Engine & Speakers…**, pick a Khmer preset per speaker, and **Lock voice** so Generate clones a fixed sample (design presets alone will drift).

</details>

<details>
<summary><strong>UI only</strong> (no native ASR / TTS / export)</summary>

<br/>

```bash
pnpm install
pnpm dev
```

Use `pnpm tauri:dev` for the full studio.

</details>

---

## Typical workflow

1. **Open / drop** a Chinese video  
2. **Extract Subs** — spoken audio only  
3. **Translate** *or* **Paste Khmer script** (one line per cue)  
4. **Generate** Edge-TTS for selected / all cues (gaps auto-tighten)  
5. **Tighten silent gaps** if an older project still has long pauses  
6. **Fit video to dub** when Khmer speech runs past the picture  
7. **Edit** on the table / timeline · mix Original Audio if needed  
8. **Export** SRT, soft subs, or burn-in dubbed video  

Settings and API keys live in **Project settings / Settings** (local on your machine).

### Optional API keys

| Mode | Need |
|------|------|
| Fast translate | Azure key + region *(else Google gtx)* |
| High Quality | DeepSeek / Qwen / Gemini key |

No key required to open a video, extract with local ASR, or try Edge TTS (Edge needs network).

---

## Build installer

```bash
pnpm install
pnpm ffmpeg:download
pnpm whisper:download
pnpm tauri:build
```

Output: `src-tauri/target/release/bundle/`

---

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm tauri:dev` | Desktop app (dev) |
| `pnpm tauri:build` | Release build |
| `pnpm dev` | UI only |
| `pnpm ffmpeg:download` | FFmpeg sidecar |
| `pnpm whisper:download` | whisper.cpp + models |
| `pnpm funasr:setup` | FunASR venv + speaker diarization (ECAPA) |
| `pnpm check` | Type / Svelte check |
| `pnpm lint` · `pnpm format` | Lint / format |

---

## Repository layout

```text
ProfessorDubbedPro/
├── docs/                 # Banner, icon, screenshots
├── src/                  # SvelteKit UI
│   ├── lib/components/   # layout · studio · ui
│   ├── lib/stores/       # project · prefs · tempo · ASR · translate
│   └── routes/
├── src-tauri/            # Tauri + Rust
│   ├── src/              # transcribe · translate · tts · export · tempo
│   ├── resources/fonts/  # Noto Sans Khmer (burn-in)
│   ├── binaries/         # FFmpeg (downloaded)
│   └── models/           # Whisper (downloaded)
├── scripts/              # ensure-* + FunASR Python
├── LICENSE
└── README.md
```

---

## Contributing

PRs and issues welcome — especially:

- ZH→KM glossary / translation quality  
- macOS / Linux packaging  
- Noisy short-video ASR  
- Optional demucs / BGM separation  

Keep changes focused; match existing TypeScript / Rust style.

[Issues](https://github.com/uysuy/ProfessorDubbedPro/issues) · [Fork](https://github.com/uysuy/ProfessorDubbedPro/fork) · [Pull requests](https://github.com/uysuy/ProfessorDubbedPro/pulls)

---

## License

**[MIT](./LICENSE)** — free for personal and commercial use, with attribution.

---

## Credits

[Tauri](https://tauri.app/) · [SvelteKit](https://kit.svelte.dev/) · [FunASR](https://github.com/modelscope/FunASR) · [whisper.cpp](https://github.com/ggerganov/whisper.cpp) · [FFmpeg](https://ffmpeg.org/) · Microsoft Edge Read Aloud

<p align="center">
  <img src="docs/icon.png" alt="" width="40" /><br/>
  <strong>Made for Khmer creators · Free for everyone</strong>
</p>
