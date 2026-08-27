import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { isTauriRuntime } from '$lib/utils/platform';

export type EnsureWebCompatibleResult = {
	path: string;
	converted: boolean;
	reason?: string | null;
};

export type VideoCompatProgress = {
	stage: string;
	message: string;
	percent: number;
};

const CHUNK_SIZE = 4 * 1024 * 1024;

async function stageVideoFile(file: File): Promise<string> {
	const path = await invoke<string>('begin_staged_file', { fileName: file.name });
	try {
		let offset = 0;
		while (offset < file.size) {
			const blob = file.slice(offset, offset + CHUNK_SIZE);
			const buffer = new Uint8Array(await blob.arrayBuffer());
			await invoke('append_staged_file', { path, chunk: Array.from(buffer) });
			offset += CHUNK_SIZE;
		}
		return path;
	} catch (err) {
		await invoke('cleanup_staged_file', { path }).catch(() => undefined);
		throw err;
	}
}

/** Prefer a real filesystem path when the host exposes one (Tauri drag-drop). */
export function fileSystemPathHint(file: File): string | null {
	const anyFile = file as File & { path?: string };
	const p = typeof anyFile.path === 'string' ? anyFile.path.trim() : '';
	return p || null;
}

export type EnsureWebCompatibleOptions = {
	videoPath?: string | null;
	videoFile?: File | null;
	onProgress?: (p: VideoCompatProgress) => void;
};

/**
 * Ensure the video can play in WebView (`<video>`): HEVC/etc. → H.264+AAC.
 * Returns the path to open (original when already compatible).
 */
export async function ensureWebCompatibleVideo(
	opts: EnsureWebCompatibleOptions
): Promise<EnsureWebCompatibleResult> {
	if (!isTauriRuntime()) {
		const path = opts.videoPath?.trim() || '';
		if (!path) throw new Error('Opening incompatible codecs needs the desktop app.');
		return { path, converted: false };
	}

	let stagedPath: string | null = null;
	let unlisten: UnlistenFn | null = null;
	try {
		if (opts.onProgress) {
			unlisten = await listen<VideoCompatProgress>('video-compat-progress', (ev) => {
				opts.onProgress?.(ev.payload);
			});
		}

		let path = opts.videoPath?.trim() || '';
		if (!path && opts.videoFile) {
			path = fileSystemPathHint(opts.videoFile) || '';
		}
		if (!path && opts.videoFile) {
			opts.onProgress?.({
				stage: 'stage',
				message: 'Preparing video…',
				percent: 4
			});
			stagedPath = await stageVideoFile(opts.videoFile);
			path = stagedPath;
		}
		if (!path) {
			throw new Error('No video path to open.');
		}

		return await invoke<EnsureWebCompatibleResult>('ensure_web_compatible_video', { path });
	} finally {
		if (unlisten) unlisten();
		// Keep staged source if convert failed mid-way? cleanup only on throw before invoke —
		// after convert, staged originals can stay until OS temp cleanup; leave as-is.
	}
}

export async function cancelVideoCompat(): Promise<void> {
	if (!isTauriRuntime()) return;
	await invoke('cancel_video_compat').catch(() => undefined);
}
