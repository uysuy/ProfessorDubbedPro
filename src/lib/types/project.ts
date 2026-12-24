export interface SubtitleCue {
	id: string;
	index: number;
	startMs: number;
	endMs: number;
	/**
	 * Hardsub / ASR picture window (set on Extract). Align locks Khmer to these
	 * so short holds like “哈哈哈” stay with CN–EN instead of packing the next line early.
	 */
	pictureStartMs?: number;
	pictureEndMs?: number;
	source: string;
	translation: string;
	speaker: string;
	pitch: number;
	speed: number;
	volume: number;
	voiceId: string;
	status: 'draft' | 'ready' | 'generated' | 'error';
	/** TTS / assigned audio clip on the TTS track. */
	assignedAudio?: {
		sourceCueId: string;
		label: string;
		/** True when created by generate (not only drag-assign). */
		generated?: boolean;
		/** Absolute path to generated audio (Edge-TTS MP3). */
		filePath?: string | null;
		/** convertFileSrc / blob URL for waveform & playback. */
		url?: string | null;
		durationMs?: number;
		engine?: string;
		/**
		 * Extra Web Audio rate so speech finishes inside the video cue window.
		 * 1 = natural length; >1 = lip-sync squeeze.
		 */
		fitPlaybackRate?: number;
		/**
		 * Exact text used when this clip was synthesized. If the cue text changes,
		 * the clip is treated as stale (avoids Hahaha row playing old speech).
		 */
		sourceText?: string;
	} | null;
}

export type MediaKind = 'video' | 'audio' | 'subtitle';

export type TrackRole = 'picture' | 'dialogue' | 'dub' | 'music' | 'sfx' | 'reference';

export interface Timecode {
	hours: number;
	minutes: number;
	seconds: number;
	frames: number;
	fps: number;
}

export interface MediaAsset {
	id: string;
	name: string;
	kind: MediaKind;
	path: string;
	durationMs: number;
	createdAt: string;
}

export interface DubbingTrack {
	id: string;
	name: string;
	role: TrackRole;
	language: string;
	muted: boolean;
	solo: boolean;
	locked: boolean;
	volumeDb: number;
}

/** On-video / burn-in subtitle look — preview and export must match. */
export type SubtitleLook = 'box' | 'outline';

export type SubtitleStyle = {
	/** ASS / CSS font family name, e.g. "Khmer OS", "Noto Sans Khmer". */
	fontFamily: string;
	/** Absolute TTF/OTF path when known (export copies into fontsdir). */
	fontFile?: string | null;
	/**
	 * Design font size in px as if the picture were 720px tall.
	 * Preview and burn-in both scale by pictureHeight / 720.
	 */
	fontSizePx: number;
	/** Anchor X of the subtitle box, 0 = left … 1 = right. */
	x: number;
	/** Anchor Y of the subtitle box, 0 = top … 1 = bottom. */
	y: number;
	/**
	 * `outline` = white text + black stroke (like many Chinese burn-ins).
	 * `box` = translucent background plate behind text.
	 */
	look: SubtitleLook;
	/** Max width of the subtitle block as a fraction of the video frame (0.2–0.98). */
	maxWidthPct: number;
	/**
	 * Black outline thickness in design px (at 720p tall). 0 = none.
	 * Only applies when `look === 'outline'`.
	 */
	outlineWidth: number;
};

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
	fontFamily: 'Noto Sans Khmer',
	fontFile: null,
	fontSizePx: 20,
	x: 0.5,
	y: 0.84,
	look: 'outline',
	maxWidthPct: 0.96,
	outlineWidth: 1
};

export interface SpeakerVoiceProfile {
	/** e.g. "Speaker 1" or renamed "Teacher" */
	id: string;
	gender: 'female' | 'male' | 'neutral';
	/**
	 * Locked Khmer preset sample for VoxCPM clone mode.
	 * Empty until the user locks a voice for this speaker.
	 */
	refWavPath: string;
	/** True once `refWavPath` is a preset lock sample (not video audio). */
	locked: boolean;
	cueCount: number;
	/** VoxCPM preset (or Edge voice) used when locking / as unlocked fallback. */
	voiceId: string;
	/** Optional video-derived clip from Detect (diagnostics only; not used for Generate). */
	videoRefWavPath?: string;
}

/** Title Liver template ids (lower thirds / cards — not dialogue subs). */
export type TitleLiverTemplateId =
	| 'soft-bar'
	| 'news-strip'
	| 'speaker-chip'
	| 'glass-ribbon'
	| 'dual-stack'
	| 'ticker-edge'
	| 'cinema-card'
	| 'spotlight'
	| 'luxe-serif'
	| 'chapter-bump'
	| 'cobalt-l3rd'
	| 'between-red'
	| 'borealis-l3rd'
	| 'sunset-l3rd'
	| 'sapphire-l3rd'
	| 'stratosphere-l3rd'
	| 'zenith-l3rd'
	| 'aeronautic-l3rd'
	| 'news-feed-l3rd'
	| 'enterprise-l3rd'
	| 'fb-player-roll'
	| 'fb-score-bug'
	| 'fb-lineup'
	| 'fb-goal-banner'
	| 'fb-sub-board'
	/* Expanded library */
	| 'pill-badge'
	| 'minimal-rule'
	| 'podcast-tag'
	| 'location-pin'
	| 'outline-stroke'
	| 'split-duo'
	| 'ribbon-fold'
	| 'gradient-wash'
	| 'moire-band'
	| 'neon-frame'
	| 'social-handle'
	| 'kinetic-stack'
	| 'glitch-pop'
	| 'breaking-slash'
	| 'anchor-desk'
	| 'countdown-bug'
	| 'bracket-title'
	| 'quote-card'
	| 'whisper-serif'
	| 'end-slate'
	| 'fb-corner-clock'
	| 'fb-possession'
	| 'fb-org-chart'
	| 'live-alert'
	| 'corner-bug';

/** Gallery category (Filmora / CapCut–style browser). */
export type TitleLiverCategoryId =
	| 'all'
	| 'essentials'
	| 'broadcast'
	| 'filmora'
	| 'capcut'
	| 'football'
	| 'cinema';

/** Timed Title Liver graphic on the picture (separate from SubtitleCue). */
export interface TitleLiverClip {
	id: string;
	templateId: TitleLiverTemplateId;
	startMs: number;
	endMs: number;
	/** Primary line (name / title). */
	line1: string;
	/** Secondary line (role / location). */
	line2: string;
	/** Optional third line (roster names, kicker, etc.). */
	line3: string;
	/** Accent color (hex). */
	accent: string;
	/** Anchor X in picture (0–1), same space as subtitle style. */
	x: number;
	/** Anchor Y in picture (0–1). */
	y: number;
	fontFamily: string;
	fontFile?: string | null;
	/** Design font size at 720p tall (preview scales like subtitles). */
	fontSizePx: number;
	/** Black outline thickness in design px. */
	outlineWidth: number;
	/** Whole-graphic scale (0.5–2). */
	scale: number;
	/** Max width as fraction of picture width (0.25–0.98). */
	maxWidthPct: number;
}

export interface DubbingProject {
	id: string;
	name: string;
	sourceLanguage: string;
	/**
	 * True after the user (or Extract / SRT import) chose a source language.
	 * Legacy projects stored dummy `en` even though Extract was always Chinese.
	 */
	sourceLanguageExplicit?: boolean;
	targetLanguage: string;
	fps: number;
	durationMs: number;
	/**
	 * Product of pitch-safe video remasters since Extract (1 = source timeline).
	 * Picture anchors stay in source time; cue start = pictureStart / mediaTempoFromSource.
	 */
	mediaTempoFromSource?: number;
	/** Active source video asset id (if any). */
	videoAssetId: string | null;
	assets: MediaAsset[];
	tracks: DubbingTrack[];
	cues: SubtitleCue[];
	/** Burn-in / preview subtitle appearance. */
	subtitleStyle: SubtitleStyle;
	/** Per-speaker voice presets, gender, and optional locked clone sample. */
	speakerBank: SpeakerVoiceProfile[];
	/** Title Liver graphics (lower thirds / cards) — not dialogue subtitles. */
	titleLiverClips: TitleLiverClip[];
	updatedAt: string;
}

export interface VoiceProfile {
	id: string;
	name: string;
	language: string;
	style: string;
	gender: 'female' | 'male' | 'neutral';
	type: 'Neural' | 'Studio' | 'Ready';
	/** Microsoft Edge short voice name for Khmer (when available). */
	edgeVoiceKm?: string;
	/** Microsoft Edge short voice name for English. */
	edgeVoiceEn?: string;
}
