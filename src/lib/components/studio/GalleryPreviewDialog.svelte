<script lang="ts">
	/**
	 * Full-screen-ish preview dialog — opened from Video Gallery on double-click.
	 * Keeps play/pause + scrub timeline out of the gallery list view.
	 */
	import { onDestroy } from 'svelte';
	import {
		LoaderCircle,
		Play,
		Pause,
		Film,
		ExternalLink,
		Download,
		ListVideo
	} from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button/index.js';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import {
		formatSecondsClock,
		getMediaPreview,
		type MediaCandidate,
		type MediaPreviewInfo
	} from '$lib/utils/link-import';

	type Props = {
		open?: boolean;
		entry: MediaCandidate | null;
		onOpenChange?: (open: boolean) => void;
		onUseVideo?: (entry: MediaCandidate) => void;
		onViewEpisodes?: (entry: MediaCandidate) => void;
	};

	let {
		open = $bindable(false),
		entry = null,
		onOpenChange,
		onUseVideo,
		onViewEpisodes
	}: Props = $props();

	let preview = $state<MediaPreviewInfo | null>(null);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let token = 0;
	let videoEl: HTMLVideoElement | undefined = $state();
	let playing = $state(false);
	let currentS = $state(0);
	let durationS = $state(0);
	let scrubbing = $state(false);

	const isSeries = $derived((entry?.kind || 'video') === 'series');
	const displayTitle = $derived(preview?.title || entry?.title || 'Preview');
	const hasStream = $derived(preview?.kind === 'stream' && Boolean(preview?.url));
	const hasEmbed = $derived(preview?.kind === 'embed' && Boolean(preview?.url));

	$effect(() => {
		if (open && entry) {
			void load(entry);
		}
		if (!open) {
			teardown();
		}
	});

	onDestroy(() => teardown());

	function setOpen(v: boolean) {
		open = v;
		onOpenChange?.(v);
		if (!v) teardown();
	}

	function teardown() {
		token += 1;
		if (videoEl) {
			try {
				videoEl.pause();
				videoEl.removeAttribute('src');
				videoEl.load();
			} catch {
				/* ignore */
			}
		}
		preview = null;
		loading = false;
		error = null;
		playing = false;
		currentS = 0;
		durationS = 0;
		scrubbing = false;
	}

	async function load(item: MediaCandidate) {
		const t = ++token;
		loading = true;
		error = null;
		playing = false;
		currentS = 0;
		durationS = item.durationS ?? 0;
		preview = {
			kind: 'none',
			url: null,
			thumbnail: item.thumbnail,
			title: item.title,
			durationS: item.durationS,
			webpageUrl: item.webpageUrl,
			site: item.site
		};

		if ((item.kind || 'video') === 'series') {
			loading = false;
			return;
		}

		try {
			const info = await getMediaPreview(item.webpageUrl);
			if (t !== token) return;
			preview = {
				...info,
				title:
					info.title && info.title !== item.id && info.title !== 'Preview'
						? info.title
						: item.title,
				durationS: info.durationS ?? item.durationS,
				thumbnail: info.thumbnail ?? item.thumbnail
			};
			if (preview.durationS != null) durationS = preview.durationS;
		} catch (e) {
			if (t !== token) return;
			error = e instanceof Error ? e.message : String(e);
		} finally {
			if (t === token) loading = false;
		}
	}

	function togglePlay() {
		const el = videoEl;
		if (!el) return;
		if (el.paused) {
			void el.play().then(() => {
				playing = true;
			});
		} else {
			el.pause();
			playing = false;
		}
	}

	function onTimeUpdate() {
		if (scrubbing || !videoEl) return;
		currentS = videoEl.currentTime || 0;
		if (videoEl.duration && Number.isFinite(videoEl.duration)) {
			durationS = videoEl.duration;
		}
	}

	function onSeekInput(e: Event & { currentTarget: HTMLInputElement }) {
		const el = videoEl;
		const v = Number(e.currentTarget.value);
		if (!el || !Number.isFinite(v)) return;
		currentS = v;
		el.currentTime = v;
	}

	function useVideo() {
		if (!entry) return;
		if (isSeries) {
			onViewEpisodes?.(entry);
			setOpen(false);
			return;
		}
		onUseVideo?.(entry);
		setOpen(false);
	}
</script>

<Dialog.Root bind:open={open} onOpenChange={setOpen}>
	<Dialog.Content
		class="flex max-h-[min(42rem,92vh)] w-[min(48rem,calc(100vw-1.5rem))] flex-col gap-3 overflow-hidden sm:max-w-3xl"
	>
		<Dialog.Header class="shrink-0 space-y-1 text-left">
			<Dialog.Title class="line-clamp-2 text-base">{displayTitle}</Dialog.Title>
			<Dialog.Description class="text-[12px] text-muted-foreground">
				{entry?.uploader ? `${entry.uploader} · ` : ''}{preview?.site || entry?.site || ''}
				{#if durationS > 0}
					· {formatSecondsClock(durationS)}
				{/if}
			</Dialog.Description>
		</Dialog.Header>

		<div
			class="relative aspect-video w-full overflow-hidden rounded-md border border-border/70 bg-black"
		>
			{#if loading}
				<div class="absolute inset-0 grid place-items-center gap-2 text-muted-foreground">
					<LoaderCircle class="size-7 animate-spin text-primary" />
					<span class="text-[12px]">Loading video…</span>
				</div>
			{:else if hasEmbed && preview?.url}
				<iframe
					title="Video preview"
					src={preview.url}
					class="size-full border-0"
					allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
					allowfullscreen
					referrerpolicy="strict-origin-when-cross-origin"
				></iframe>
			{:else if hasStream && preview?.url}
				<video
					bind:this={videoEl}
					class="size-full object-contain"
					src={preview.url}
					playsinline
					preload="metadata"
					onclick={togglePlay}
					onplay={() => (playing = true)}
					onpause={() => (playing = false)}
					ontimeupdate={onTimeUpdate}
					onloadedmetadata={onTimeUpdate}
				>
					<track kind="captions" />
				</video>
			{:else if preview?.thumbnail || entry?.thumbnail}
				<img
					src={preview?.thumbnail || entry?.thumbnail || ''}
					alt=""
					class="size-full object-contain opacity-90"
					referrerpolicy="no-referrer"
				/>
				<div
					class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-3 py-2 text-[11px] text-white/90"
				>
					{#if isSeries}
						Series — open episodes to pick a video.
					{:else}
						Stream preview unavailable — thumbnail only. You can still use the video.
					{/if}
				</div>
			{:else}
				<div class="absolute inset-0 grid place-items-center text-muted-foreground">
					<Film class="size-8 opacity-50" />
				</div>
			{/if}
		</div>

		{#if hasStream}
			<div class="flex shrink-0 flex-col gap-2">
				<input
					type="range"
					class="gallery-seek w-full accent-primary"
					min="0"
					max={Math.max(0.1, durationS)}
					step="0.05"
					value={currentS}
					aria-label="Seek"
					onpointerdown={() => (scrubbing = true)}
					onpointerup={() => (scrubbing = false)}
					onpointercancel={() => (scrubbing = false)}
					oninput={onSeekInput}
				/>
				<div class="flex items-center gap-3">
					<Button size="sm" variant="secondary" onclick={togglePlay}>
						{#if playing}
							<Pause class="size-3.5" /> Pause
						{:else}
							<Play class="size-3.5" /> Play
						{/if}
					</Button>
					<span class="font-mono text-[11px] text-muted-foreground">
						{formatSecondsClock(currentS)}
						/
						{formatSecondsClock(durationS)}
					</span>
				</div>
			</div>
		{:else if hasEmbed}
			<p class="text-[11px] text-muted-foreground">
				Embedded player — use the on-player controls to play / pause / seek.
			</p>
		{/if}

		{#if error}
			<p class="text-[11px] text-amber-700 dark:text-amber-400">{error}</p>
		{/if}

		<Dialog.Footer class="shrink-0 flex-wrap gap-2 sm:justify-between">
			<Button
				variant="outline"
				size="sm"
				onclick={() => {
					const url = entry?.webpageUrl;
					if (url) window.open(url, '_blank', 'noopener,noreferrer');
				}}
			>
				<ExternalLink class="size-3.5" /> Open page
			</Button>
			<div class="flex flex-wrap gap-2">
				<Button variant="outline" size="sm" onclick={() => setOpen(false)}>Close</Button>
				{#if isSeries}
					<Button size="sm" onclick={useVideo}>
						<ListVideo class="size-3.5" /> View episodes
					</Button>
				{:else}
					<Button size="sm" onclick={useVideo}>
						<Download class="size-3.5" /> Use this video
					</Button>
				{/if}
			</div>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	.gallery-seek {
		height: 0.35rem;
		cursor: pointer;
	}
</style>
