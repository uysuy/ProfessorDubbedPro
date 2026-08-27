<script lang="ts">
	import { onDestroy } from 'svelte';
	import {
		LayoutGrid,
		LoaderCircle,
		Download,
		ScanText,
		AlertTriangle,
		Film,
		Search,
		ChevronDown,
		ListVideo,
		Eye
	} from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Input } from '$lib/components/ui/input/index.js';
	import { Label } from '$lib/components/ui/label/index.js';
	import { Progress } from '$lib/components/ui/progress/index.js';
	import { Checkbox } from '$lib/components/ui/checkbox/index.js';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import EpisodePickerDialog from '$lib/components/studio/EpisodePickerDialog.svelte';
	import GalleryPreviewDialog from '$lib/components/studio/GalleryPreviewDialog.svelte';
	import { dndStore } from '$lib/stores/dnd.svelte';
	import { projectStore } from '$lib/stores/project.svelte';
	import { studioUi } from '$lib/stores/studio-ui.svelte';
	import { tempoStore } from '$lib/stores/tempo.svelte';
	import { isTauriRuntime } from '$lib/utils/platform';
	import {
		cancelLinkImport,
		downloadMediaLink,
		formatSecondsClock,
		getLinkImportToolsStatus,
		listenLinkImportProgress,
		parseClockToSeconds,
		resolveMediaLink,
		type MediaCandidate
	} from '$lib/utils/link-import';
	import {
		DEFAULT_GALLERY_SITE_ID,
		DEFAULT_GALLERY_CATEGORY_ID,
		GALLERY_SITE_COUNT,
		filterGallerySites,
		galleryBrowseRequest,
		galleryCategoriesForSite,
		galleryCategoryById,
		gallerySearchQuery,
		gallerySiteById,
		siteCanAutoBrowse,
		type GalleryCategory,
		type GallerySite
	} from '$lib/utils/video-gallery';

	const open = $derived(studioUi.linkImportOpen);

	let query = $state('');
	/** `browse` = gallery + list + preview. `options` = download settings. */
	let step = $state<'browse' | 'options'>('browse');
	let busy = $state(false);
	let loadingMore = $state(false);
	let error = $state<string | null>(null);
	let status = $state<string | null>(null);
	let percent = $state(0);
	let siteLabel = $state('');
	let listLabel = $state('results');
	let entries = $state<MediaCandidate[]>([]);
	let selected = $state<MediaCandidate | null>(null);
	let listFilter = $state('');
	let startClock = $state('');
	let endClock = $state('');
	let writeSubs = $state(true);
	let runOcr = $state(false);
	let ocrInterval = $state('1');
	let rightsOk = $state(false);
	let toolsHint = $state('');
	let ocrReady = $state(false);
	let unlisten: (() => void) | null = null;

	let selectedSiteId = $state(DEFAULT_GALLERY_SITE_ID);
	let selectedCategoryId = $state(DEFAULT_GALLERY_CATEGORY_ID);
	let siteFilterText = $state('');
	let siteMenuOpen = $state(false);
	let autoLoadToken = 0;
	let moreSeedIndex = $state(0);
	let nextPlaylistStart = $state(1);
	let hasMore = $state(true);
	let activeListSeed = $state('');
	let browseMode = $state<'search' | 'playlist' | 'catalog'>('search');
	let moreSeeds = $state<string[]>([]);
	let pageSize = $state(24);
	let browseHint = $state<string | null>(null);

	let episodeDialogOpen = $state(false);
	let episodeSeries = $state<MediaCandidate | null>(null);
	let previewDialogOpen = $state(false);
	let previewEntry = $state<MediaCandidate | null>(null);

	const selectedSite = $derived(gallerySiteById(selectedSiteId));
	const siteChoices = $derived(filterGallerySites(siteFilterText, 100));
	const siteCategories = $derived(galleryCategoriesForSite(selectedSiteId));
	const activeCategory = $derived(
		galleryCategoryById(selectedCategoryId) ?? siteCategories[0] ?? null
	);

	const filteredEntries = $derived.by(() => {
		const q = listFilter.trim().toLowerCase();
		if (!q) return entries;
		return entries.filter((e) => {
			const hay = `${e.title} ${e.uploader ?? ''} ${e.site}`.toLowerCase();
			return hay.includes(q);
		});
	});

	const selectedIsSeries = $derived((selected?.kind || 'video') === 'series');

	function onOpenChange(v: boolean) {
		if (!v && busy) return;
		studioUi.linkImportOpen = v;
		if (!v) {
			siteMenuOpen = false;
			episodeDialogOpen = false;
			previewDialogOpen = false;
			resetSoft();
		} else {
			void refreshTools();
			void browseSelectedSite();
		}
	}

	function resetSoft() {
		error = null;
		status = null;
		percent = 0;
		if (!busy) {
			step = 'browse';
			entries = [];
			selected = null;
			listFilter = '';
			listLabel = 'results';
			siteLabel = '';
			moreSeedIndex = 0;
			nextPlaylistStart = 1;
			hasMore = true;
			activeListSeed = '';
			loadingMore = false;
			query = '';
			episodeSeries = null;
			previewEntry = null;
			browseHint = null;
			selectedCategoryId = DEFAULT_GALLERY_CATEGORY_ID;
		}
	}

	async function applyBrowseRequest(
		req: ReturnType<typeof galleryBrowseRequest>,
		userQuery: string
	) {
		browseMode = req.mode;
		moreSeeds = req.moreSeeds ?? [];
		moreSeedIndex = 0;
		pageSize = req.pageSize;
		nextPlaylistStart = 1;
		hasMore =
			req.mode === 'catalog' ? (req.moreSeeds?.length ?? 0) > 0 : req.shouldLoad;
		activeListSeed = req.raw;
		query = userQuery;
		browseHint = req.hint ?? null;
		error = null;

		if (!req.shouldLoad || !req.raw) {
			entries = [];
			selected = null;
			hasMore = false;
			status = null;
			return;
		}

		const token = ++autoLoadToken;
		if (req.mode === 'search') {
			await runResolve(req.raw, {
				replace: true,
				playlistStart: undefined,
				playlistEnd: undefined
			});
			nextPlaylistStart = req.pageSize + 1;
		} else if (req.mode === 'playlist') {
			await runResolve(req.raw, {
				replace: true,
				playlistStart: 1,
				playlistEnd: req.pageSize
			});
			nextPlaylistStart = req.pageSize + 1;
		} else {
			await runResolve(req.raw, { replace: true });
		}
		if (token !== autoLoadToken) return;
	}

	async function browseSelectedSite(userQuery = '') {
		const site = gallerySiteById(selectedSiteId);
		if (!site) return;
		const cats = galleryCategoriesForSite(site.id);
		const cat =
			cats.find((c) => c.id === selectedCategoryId) ??
			(!userQuery.trim() ? cats[0] : null) ??
			null;
		if (cat && !userQuery.trim()) selectedCategoryId = cat.id;
		const req = galleryBrowseRequest(site, userQuery, 24, cat);
		await applyBrowseRequest(req, userQuery);
	}

	function pickSite(site: GallerySite) {
		selectedSiteId = site.id;
		siteFilterText = '';
		siteMenuOpen = false;
		const cats = galleryCategoriesForSite(site.id);
		selectedCategoryId = cats[0]?.id ?? '';
		void browseSelectedSite('');
	}

	function pickCategory(cat: GalleryCategory) {
		selectedCategoryId = cat.id;
		void browseSelectedSite('');
	}

	function mergeEntries(incoming: MediaCandidate[]): number {
		const seen = new Set(entries.map((e) => e.id + '|' + e.webpageUrl));
		const added: MediaCandidate[] = [];
		for (const e of incoming) {
			const key = e.id + '|' + e.webpageUrl;
			if (seen.has(key)) continue;
			seen.add(key);
			added.push({ ...e, kind: e.kind || 'video' });
		}
		if (added.length) entries = [...entries, ...added];
		return added.length;
	}

	async function loadMore() {
		if (!hasMore || loadingMore || busy) return;
		loadingMore = true;
		error = null;
		try {
			if (browseMode === 'catalog') {
				if (moreSeedIndex >= moreSeeds.length) {
					hasMore = false;
					return;
				}
				const seed = moreSeeds[moreSeedIndex]!;
				moreSeedIndex += 1;
				const result = await resolveMediaLink(seed);
				mergeEntries(result.entries);
				if (moreSeedIndex >= moreSeeds.length) hasMore = false;
				return;
			}

			if (browseMode === 'search') {
				const site = selectedSite;
				const fromList = activeListSeed.match(
					/^(ytsearch|bilisearch|nicosearch|scsearch|gvsearch|yvsearch|rkfnsearch)\d*:/i
				);
				const key =
					fromList?.[1]?.toLowerCase() ||
					(site?.nativeSearch && site.searchKey && site.searchKey !== 'gvsearch'
						? site.searchKey
						: null) ||
					(activeCategory?.mode === 'search' ? 'ytsearch' : null) ||
					'ytsearch';
				const seed =
					query.trim() ||
					(activeCategory?.mode === 'search' ? activeCategory.seed : '') ||
					site?.defaultQuery ||
					'';
				if (!seed) {
					hasMore = false;
					return;
				}
				const total = nextPlaylistStart + pageSize - 1;
				const raw = gallerySearchQuery(key, seed, total);
				const result = await resolveMediaLink(raw);
				const fresh = result.entries.slice(nextPlaylistStart - 1);
				const n = mergeEntries(fresh);
				nextPlaylistStart = total + 1;
				if (n === 0 || fresh.length < pageSize / 2) hasMore = false;
				return;
			}

			if (browseMode === 'playlist' && activeListSeed) {
				const start = Math.max(1, nextPlaylistStart);
				const end = start + pageSize - 1;
				const result = await resolveMediaLink(activeListSeed, {
					playlistStart: start,
					playlistEnd: end
				});
				const n = mergeEntries(result.entries);
				nextPlaylistStart = end + 1;
				if (n === 0 || result.entries.length < pageSize / 2) {
					if (moreSeedIndex < moreSeeds.length) {
						const seed = moreSeeds[moreSeedIndex]!;
						moreSeedIndex += 1;
						activeListSeed = seed;
						const extra = await resolveMediaLink(seed, {
							playlistStart: 1,
							playlistEnd: pageSize
						});
						mergeEntries(extra.entries);
						nextPlaylistStart = pageSize + 1;
					} else {
						hasMore = false;
					}
				}
			}
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			hasMore = false;
		} finally {
			loadingMore = false;
		}
	}

	function onListScroll(e: Event & { currentTarget: HTMLDivElement }) {
		const el = e.currentTarget;
		if (el.scrollTop + el.clientHeight >= el.scrollHeight - 48) {
			void loadMore();
		}
	}

	async function refreshTools() {
		if (!isTauriRuntime()) {
			toolsHint = 'Video Gallery requires the desktop app (`pnpm tauri:dev`).';
			return;
		}
		try {
			const s = await getLinkImportToolsStatus();
			ocrReady = s.ocrReady;
			toolsHint = s.ytdlp
				? `yt-dlp ready · ${GALLERY_SITE_COUNT.toLocaleString()} supported sites`
				: 'yt-dlp missing — run `pnpm ytdlp:download` and restart';
			if (runOcr && !ocrReady) toolsHint += ' · OCR needs `pnpm ocr:setup`';
		} catch (e) {
			toolsHint = e instanceof Error ? e.message : String(e);
		}
	}

	async function ensureProgressListener() {
		if (unlisten || !isTauriRuntime()) return;
		unlisten = await listenLinkImportProgress((p) => {
			percent = Math.max(0, Math.min(100, Math.round(p.percent)));
			status = p.message || p.stage;
		});
	}

	onDestroy(() => {
		unlisten?.();
		unlisten = null;
	});

	async function runResolve(
		raw: string,
		opts?: {
			replace?: boolean;
			playlistStart?: number;
			playlistEnd?: number;
		}
	) {
		error = null;
		if (!isTauriRuntime()) {
			error = 'Video Gallery requires the desktop app.';
			return;
		}
		await cancelLinkImport().catch(() => undefined);
		busy = true;
		status = 'Loading gallery…';
		percent = 5;
		selected = null;
		await ensureProgressListener();
		try {
			const result = await resolveMediaLink(raw, {
				playlistStart: opts?.playlistStart,
				playlistEnd: opts?.playlistEnd
			});
			siteLabel = result.input.site;
			listLabel = result.listLabel || (result.entries.length > 1 ? 'results' : 'video');
			const mapped = result.entries.map((e) => ({
				...e,
				kind: e.kind || 'video'
			}));
			if (opts?.replace === false) {
				mergeEntries(mapped);
			} else {
				entries = mapped;
			}
			step = 'browse';
			status = null;
			listFilter = '';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			if (opts?.replace !== false) {
				entries = [];
				selected = null;
			}
		} finally {
			busy = false;
			percent = 0;
		}
	}

	async function onLookup() {
		const raw = query.trim();
		const site = selectedSite;
		if (!raw && !site) {
			error = 'Pick a website or enter a search / URL.';
			return;
		}
		if (/^https?:\/\//i.test(raw) || /^(ytsearch|bilisearch|gvsearch|scsearch|nicosearch)/i.test(raw)) {
			activeListSeed = raw;
			browseMode = /^https?:\/\//i.test(raw) ? 'playlist' : 'search';
			moreSeedIndex = 0;
			nextPlaylistStart = 1;
			hasMore = true;
			await runResolve(raw, { replace: true });
			return;
		}
		await browseSelectedSite(raw || site?.defaultQuery || '');
	}

	function selectEntry(entry: MediaCandidate) {
		selected = entry;
		error = null;
	}

	function openPreviewDialog(entry: MediaCandidate) {
		selected = entry;
		previewEntry = entry;
		previewDialogOpen = true;
		error = null;
	}

	function openEpisodesDialog(entry?: MediaCandidate | null) {
		const series = entry ?? selected;
		if (!series || (series.kind || 'video') !== 'series') return;
		episodeSeries = series;
		episodeDialogOpen = true;
	}

	function onEpisodePicked(episode: MediaCandidate) {
		selected = { ...episode, kind: 'video' };
		step = 'options';
		error = null;
	}

	function useSelectedVideo(entry?: MediaCandidate | null) {
		const item = entry ?? selected;
		if (!item) return;
		selected = item;
		if ((item.kind || 'video') === 'series') {
			openEpisodesDialog(item);
			return;
		}
		step = 'options';
		error = null;
	}

	async function onImport() {
		if (!selected || (selected.kind || 'video') === 'series') return;
		if (!rightsOk) {
			error = 'Confirm you have the right to download and dub this content.';
			return;
		}
		const startS = startClock.trim() ? parseClockToSeconds(startClock) : null;
		const endS = endClock.trim() ? parseClockToSeconds(endClock) : null;
		if (startClock.trim() && startS == null) {
			error = 'Start time must be MM:SS, HH:MM:SS, or seconds.';
			return;
		}
		if (endClock.trim() && endS == null) {
			error = 'End time must be MM:SS, HH:MM:SS, or seconds.';
			return;
		}
		if (startS != null && endS != null && endS <= startS) {
			error = 'End must be after start.';
			return;
		}

		busy = true;
		error = null;
		status = 'Downloading…';
		percent = 8;
		await ensureProgressListener();

		try {
			const result = await downloadMediaLink({
				url: selected.webpageUrl,
				title: selected.title,
				startS,
				endS,
				writeSubs,
				runOcr,
				ocrIntervalS: Number(ocrInterval) || 1
			});

			const ok = await projectStore.setVideoFromPath(result.videoPath);
			if (!ok) throw new Error('Downloaded, but could not open the video in the studio.');
			tempoStore.syncFromProject();

			if (result.subtitlePath) {
				try {
					const { readTextFile } = await import('@tauri-apps/plugin-fs');
					const raw = await readTextFile(result.subtitlePath);
					const { count } = projectStore.importSrtText(raw, {
						replace: true,
						fileName: result.subtitlePath.split(/[/\\]/).pop() || 'import.srt'
					});
					const src =
						result.subtitleSource === 'ocr'
							? 'OCR hardsubs'
							: result.subtitleSource === 'soft'
								? 'soft/auto subs'
								: 'subs';
					dndStore.flash(
						count > 0
							? `Imported “${result.title}” · ${count} cues from ${src}`
							: `Imported “${result.title}”`
					);
				} catch {
					dndStore.flash(`Imported “${result.title}” — subtitles skipped`);
				}
			} else {
				dndStore.flash(`Imported “${result.title}” — Extract Subs or Paste script next`);
			}

			studioUi.linkImportOpen = false;
			resetSoft();
			query = '';
			startClock = '';
			endClock = '';
			rightsOk = false;
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			if (/cancel/i.test(message)) {
				status = 'Cancelled';
				error = null;
			} else {
				error = message;
			}
			step = 'options';
		} finally {
			busy = false;
			percent = 0;
			status = null;
		}
	}

	async function onCancel() {
		await cancelLinkImport();
		busy = false;
		status = 'Cancelled';
		step = 'browse';
	}
</script>

<Dialog.Root open={open} onOpenChange={onOpenChange}>
	<Dialog.Content
		class="flex max-h-[min(90vh,880px)] w-full max-w-[min(64rem,calc(100%-2rem))] flex-col gap-3 overflow-hidden p-4 sm:max-w-[min(64rem,calc(100%-2rem))]"
		showCloseButton={!busy}
	>
		<Dialog.Header class="shrink-0 pr-8 text-left">
			<Dialog.Title class="flex items-center gap-2">
				<LayoutGrid class="size-4 text-primary" />
				Video Gallery
			</Dialog.Title>
			<Dialog.Description>
				Pick a website ({GALLERY_SITE_COUNT.toLocaleString()}+). WeTV / YouTube / Dailymotion have
				<strong class="font-medium text-foreground">categories</strong> with many titles — other
				sites load homepage titles automatically (or paste a video URL). Double-click to preview.
			</Dialog.Description>
		</Dialog.Header>

		{#if toolsHint}
			<p
				class="shrink-0 rounded-md border border-border/60 bg-muted/20 px-2.5 py-1.5 text-[11px] text-muted-foreground"
			>
				{toolsHint}
			</p>
		{/if}

		<div class="gallery-body min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
			{#if step === 'browse'}
				<div class="min-w-0 space-y-3 py-1">
					<!-- Website dropdown + search -->
					<div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start">
						<div class="relative min-w-0 flex-1 basis-[14rem]">
							<Label class="mb-1 text-[10px] text-muted-foreground" for="gallery-site"
								>Website</Label
							>
							<button
								id="gallery-site"
								type="button"
								class="flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-border/70 bg-background px-3 text-left text-[12px] hover:bg-muted/30"
								disabled={busy}
								aria-expanded={siteMenuOpen}
								aria-haspopup="listbox"
								onclick={() => (siteMenuOpen = !siteMenuOpen)}
							>
								<span class="truncate font-medium"
									>{selectedSite?.label ?? 'Select website…'}</span
								>
								<ChevronDown class="size-3.5 shrink-0 opacity-60" />
							</button>
							{#if siteMenuOpen}
								<div
									class="absolute z-40 mt-1 w-full overflow-hidden rounded-md border border-border bg-popover shadow-lg"
									role="listbox"
								>
									<div class="border-b border-border/60 p-2">
										<Input
											class="h-8 text-[12px]"
											placeholder="Filter {GALLERY_SITE_COUNT.toLocaleString()} sites…"
											bind:value={siteFilterText}
											autofocus
										/>
									</div>
									<div class="max-h-56 overflow-y-auto p-1">
										{#each siteChoices as site (site.id)}
											<button
												type="button"
												role="option"
												aria-selected={selectedSiteId === site.id}
												class="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-[12px]
													{selectedSiteId === site.id
													? 'bg-primary/15 text-foreground'
													: 'hover:bg-muted/50'}"
												onclick={() => pickSite(site)}
											>
												<span class="truncate">{site.label}</span>
												<span class="shrink-0 text-[10px] text-muted-foreground">
													{#if galleryCategoriesForSite(site.id).length}
														categories
													{:else if site.browse}
														catalog
													{:else if site.nativeSearch}
														search
													{:else}
														URL / keywords
													{/if}
												</span>
											</button>
										{/each}
										{#if !siteChoices.length}
											<p class="px-2 py-3 text-center text-[11px] text-muted-foreground">
												No sites match
											</p>
										{/if}
									</div>
								</div>
							{/if}
						</div>

						<div class="min-w-0 flex-[1.4]">
							<Label class="mb-1 text-[10px] text-muted-foreground" for="gallery-query"
								>Search / URL</Label
							>
							<div class="flex gap-2">
								<Input
									id="gallery-query"
									class="h-9 min-w-0 flex-1 text-[12px]"
									placeholder="Keywords for this site, or paste any supported URL"
									bind:value={query}
									disabled={busy}
									onkeydown={(e) => {
										if (e.key === 'Enter') {
											e.preventDefault();
											void onLookup();
										}
									}}
								/>
								<Button
									size="sm"
									class="h-9 shrink-0"
									disabled={busy}
									onclick={() => void onLookup()}
								>
									{#if busy && !entries.length}
										<LoaderCircle class="size-3.5 animate-spin" />
									{:else}
										<Search class="size-3.5" />
									{/if}
									Browse
								</Button>
							</div>
						</div>
					</div>

					{#if siteCategories.length}
						<div class="gallery-categories flex min-w-0 max-w-full gap-2 overflow-x-auto pb-1">
							{#each siteCategories as cat (cat.id)}
								<button
									type="button"
									class="shrink-0 rounded-full border px-3.5 py-1.5 text-[11px] whitespace-nowrap transition-colors
										{selectedCategoryId === cat.id
										? 'border-primary/60 bg-primary/15 font-medium text-foreground'
										: 'border-border/50 bg-background text-muted-foreground hover:border-border hover:text-foreground'}"
									disabled={busy}
									title={cat.description}
									onclick={() => pickCategory(cat)}
								>
									{cat.label}
								</button>
							{/each}
						</div>
					{/if}

					<div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
						<p class="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
							{#if selectedSite}
								<span class="font-medium text-foreground">{selectedSite.label}</span>
								{#if activeCategory && siteCategories.length}
									· {activeCategory.label}
								{:else if selectedSite.nativeSearch}
									· native search
								{:else if selectedSite.browse}
									· catalog
								{:else}
									· paste URL or keywords
								{/if}
							{/if}
							{#if entries.length}
								· <span class="font-medium text-foreground">{filteredEntries.length}</span>
								{#if filteredEntries.length !== entries.length}
									/ {entries.length}
								{/if}
								{listLabel}
								{#if siteLabel}
									· {siteLabel}
								{/if}
							{/if}
						</p>
						<Input
							class="h-8 w-full max-w-[12rem] text-[11px] sm:w-44"
							placeholder="Filter titles…"
							bind:value={listFilter}
							disabled={busy || !entries.length}
						/>
					</div>

					{#if browseHint && !entries.length && !busy}
						<p
							class="rounded-md border border-border/60 bg-muted/15 px-2.5 py-2 text-[11px] text-muted-foreground"
						>
							{browseHint}
						</p>
					{/if}

					<!-- Full-width title list (preview is a separate dialog on double-click) -->
					<div class="flex min-h-0 min-w-0 flex-col gap-2">
						{#if selected}
							<div
								class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/15 px-2.5 py-2"
							>
								<p class="min-w-0 flex-1 truncate text-[12px]">
									<span class="font-medium text-foreground">{selected.title}</span>
									<span class="text-muted-foreground">
										· double-click to preview
									</span>
								</p>
								<div class="flex shrink-0 flex-wrap gap-1.5">
									<Button
										size="sm"
										variant="secondary"
										class="h-7 text-[11px]"
										onclick={() => openPreviewDialog(selected!)}
									>
										<Eye class="size-3.5" /> Preview
									</Button>
									{#if selectedIsSeries}
										<Button
											size="sm"
											variant="outline"
											class="h-7 text-[11px]"
											disabled={busy}
											onclick={() => openEpisodesDialog(selected)}
										>
											<ListVideo class="size-3.5" /> Episodes
										</Button>
									{/if}
								</div>
							</div>
						{/if}
						<div
							class="max-h-[min(32rem,52vh)] min-h-[14rem] space-y-1 overflow-y-auto rounded-lg border border-border/60 bg-muted/10 p-2"
							role="listbox"
							aria-label="Video gallery list"
							onscroll={onListScroll}
						>
							{#if busy && !entries.length}
								<div class="grid place-items-center gap-2 px-2 py-10 text-muted-foreground">
									<LoaderCircle class="size-5 animate-spin text-primary" />
									<span class="text-[11px]">Loading {selectedSite?.label ?? 'gallery'}…</span>
								</div>
							{:else if filteredEntries.length}
								{#each filteredEntries as entry (entry.id + entry.webpageUrl)}
									{@const active = selected?.webpageUrl === entry.webpageUrl}
									{@const isSeries = (entry.kind || 'video') === 'series'}
									<button
										type="button"
										role="option"
										aria-selected={active}
										class="flex w-full gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors
											{active
											? 'border-primary/50 bg-primary/10'
											: 'border-transparent bg-transparent hover:border-border/70 hover:bg-muted/40'}"
										onclick={() => selectEntry(entry)}
										ondblclick={() => {
											if (isSeries) {
												selectEntry(entry);
												openEpisodesDialog(entry);
											} else {
												openPreviewDialog(entry);
											}
										}}
									>
										<div
											class="relative h-14 w-[5.5rem] shrink-0 overflow-hidden rounded-md bg-muted/50 ring-1 ring-border/50"
										>
											{#if entry.thumbnail}
												<img
													src={entry.thumbnail}
													alt=""
													class="size-full object-cover"
													loading="lazy"
													referrerpolicy="no-referrer"
												/>
											{:else}
												<div class="grid size-full place-items-center text-muted-foreground">
													<Film class="size-4 opacity-60" />
												</div>
											{/if}
											{#if entry.durationS != null}
												<span
													class="absolute right-0.5 bottom-0.5 rounded bg-black/75 px-1 font-mono text-[9px] text-white"
												>
													{formatSecondsClock(entry.durationS)}
												</span>
											{:else if isSeries}
												<span
													class="absolute right-0.5 bottom-0.5 rounded bg-black/75 px-1 text-[9px] text-white"
												>
													Series
												</span>
											{/if}
										</div>
										<span class="min-w-0 flex-1">
											<span class="line-clamp-2 text-[12px] font-medium text-foreground"
												>{entry.title}</span
											>
											<span
												class="mt-0.5 flex items-center gap-1 truncate text-[10px] text-muted-foreground"
											>
												{#if entry.uploader && entry.uploader !== entry.title}
													<span class="truncate">{entry.uploader}</span>
												{:else}
													<span class="truncate opacity-70">{entry.site}</span>
												{/if}
											</span>
										</span>
									</button>
								{/each}
								<div class="px-1 py-2 text-center">
									{#if loadingMore}
										<span
											class="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
										>
											<LoaderCircle class="size-3.5 animate-spin" /> Loading more…
										</span>
									{:else if hasMore}
										<Button
											variant="outline"
											size="sm"
											class="h-7 text-[11px]"
											disabled={busy}
											onclick={() => void loadMore()}
										>
											Load more
										</Button>
									{:else}
										<span class="text-[10px] text-muted-foreground">End of list</span>
									{/if}
								</div>
							{:else}
								<div class="space-y-2 px-3 py-8 text-center text-[11px] text-muted-foreground">
									<p class="font-medium text-foreground/80">
										{#if busy}
											Loading titles…
										{:else if browseHint}
											Couldn’t load homepage titles
										{:else}
											No titles yet
										{/if}
									</p>
									<p>
										{#if siteCategories.length}
											Pick a category chip above — that loads many titles (like before).
										{:else if siteCanAutoBrowse(selectedSite)}
											Browse loads videos from this site’s homepage. Double-click to preview, or
											paste a direct video URL.
										{:else}
											Most of the 1,390+ sites need a <strong>pasted video URL</strong>. For a full
											movie shelf, choose <strong>WeTV</strong>, <strong>youtube</strong>, or
											<strong>dailymotion</strong> and pick a category.
										{/if}
									</p>
								</div>
							{/if}
						</div>
					</div>
				</div>
			{:else}
				<div class="space-y-3 py-1">
					<div class="flex gap-3 rounded-md border border-border/60 bg-muted/15 px-2.5 py-2">
						{#if selected?.thumbnail}
							<img
								src={selected.thumbnail}
								alt=""
								class="h-14 w-[5.5rem] shrink-0 rounded object-cover ring-1 ring-border/50"
								referrerpolicy="no-referrer"
							/>
						{/if}
						<div class="min-w-0">
							<p class="line-clamp-2 text-[12px] font-medium text-foreground">{selected?.title}</p>
							<p class="mt-0.5 text-[10px] text-muted-foreground">
								{selected?.site}
								{#if selected?.durationS != null}
									· {formatSecondsClock(selected.durationS)}
								{/if}
							</p>
						</div>
					</div>

					<div class="grid grid-cols-2 gap-2">
						<div class="space-y-1">
							<Label for="link-start">Start (optional)</Label>
							<Input id="link-start" placeholder="0:00" bind:value={startClock} disabled={busy} />
						</div>
						<div class="space-y-1">
							<Label for="link-end">End (optional)</Label>
							<Input id="link-end" placeholder="5:00" bind:value={endClock} disabled={busy} />
						</div>
					</div>
					<p class="text-[10px] text-muted-foreground">
						MM:SS or HH:MM:SS — leave blank for the full video.
					</p>

					<label class="flex items-start gap-2 text-[12px] text-foreground">
						<Checkbox bind:checked={writeSubs} disabled={busy} class="mt-0.5" />
						<span class="leading-snug">
							<span class="font-medium">Prefer soft / auto subtitles</span>
							<span class="block text-[10px] text-muted-foreground"
								>When the site provides them (best timing).</span
							>
						</span>
					</label>

					<label class="flex items-start gap-2 text-[12px] text-foreground">
						<Checkbox bind:checked={runOcr} disabled={busy} class="mt-0.5" />
						<span class="leading-snug">
							<span class="inline-flex items-center gap-1 font-medium"
								><ScanText class="size-3.5" /> OCR burned-in hardsubs</span
							>
							<span class="block text-[10px] text-muted-foreground">
								{#if ocrReady}
									Samples the bottom subtitle band (~every second).
								{:else}
									Needs <code class="text-[10px]">pnpm ocr:setup</code> first.
								{/if}
							</span>
						</span>
					</label>

					{#if runOcr}
						<div class="space-y-1 pl-6">
							<Label for="ocr-interval">OCR interval (seconds)</Label>
							<Input id="ocr-interval" class="max-w-24" bind:value={ocrInterval} disabled={busy} />
						</div>
					{/if}

					<label
						class="flex items-start gap-2 rounded-md border border-amber-500/25 bg-amber-500/5 px-2.5 py-2 text-[11px] text-foreground"
					>
						<Checkbox bind:checked={rightsOk} disabled={busy} class="mt-0.5" />
						<span class="leading-snug">
							<span class="inline-flex items-center gap-1 font-medium"
								><AlertTriangle class="size-3.5 text-amber-600 dark:text-amber-400" />
								I have the right to download and dub this media</span
							>
						</span>
					</label>
				</div>
			{/if}
		</div>

		{#if busy || status}
			<div class="shrink-0 space-y-1.5">
				<div class="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
					<span class="truncate">{status || 'Working…'}</span>
					<span class="font-mono">{percent}%</span>
				</div>
				<Progress value={percent} class="h-1.5" />
			</div>
		{/if}

		{#if error}
			<p
				class="max-h-28 shrink-0 overflow-y-auto rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-[11px] text-destructive whitespace-pre-wrap"
			>
				{error}
			</p>
		{/if}

		<Dialog.Footer class="shrink-0 gap-2 sm:justify-between">
			<div class="flex gap-2">
				{#if step === 'options'}
					<Button
						variant="ghost"
						size="sm"
						disabled={busy}
						onclick={() => {
							step = 'browse';
							error = null;
						}}
					>
						Back
					</Button>
				{/if}
			</div>
			<div class="flex gap-2">
				{#if busy}
					<Button variant="outline" size="sm" onclick={() => void onCancel()}>Cancel</Button>
				{:else}
					<Button variant="outline" size="sm" onclick={() => onOpenChange(false)}>Close</Button>
				{/if}
				{#if step === 'browse'}
					{#if selectedIsSeries}
						<Button
							size="sm"
							variant="secondary"
							disabled={!selected || busy}
							onclick={() => openEpisodesDialog(selected)}
						>
							<ListVideo class="size-3.5" /> View episodes
						</Button>
					{/if}
					{#if selected && !selectedIsSeries}
						<Button
							size="sm"
							variant="secondary"
							disabled={busy}
							onclick={() => openPreviewDialog(selected!)}
						>
							<Eye class="size-3.5" /> Preview
						</Button>
					{/if}
					<Button
						size="sm"
						disabled={!selected || busy || selectedIsSeries}
						onclick={() => useSelectedVideo()}
					>
						Use this video
					</Button>
				{:else}
					<Button
						size="sm"
						disabled={busy || !selected || !rightsOk || selectedIsSeries}
						onclick={() => void onImport()}
					>
						{#if busy}
							<LoaderCircle class="size-3.5 animate-spin" />
						{:else}
							<Download class="size-3.5" />
						{/if}
						Download & open
					</Button>
				{/if}
			</div>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<EpisodePickerDialog
	bind:open={episodeDialogOpen}
	series={episodeSeries}
	onPickEpisode={onEpisodePicked}
/>

<GalleryPreviewDialog
	bind:open={previewDialogOpen}
	entry={previewEntry}
	onUseVideo={(e) => useSelectedVideo(e)}
	onViewEpisodes={(e) => openEpisodesDialog(e)}
/>

<style>
	.gallery-body {
		min-width: 0;
	}
	.gallery-categories {
		scrollbar-width: thin;
		max-width: 100%;
	}
	.gallery-categories::-webkit-scrollbar {
		height: 6px;
	}
	.gallery-categories::-webkit-scrollbar-thumb {
		background: color-mix(in oklab, var(--muted-foreground) 35%, transparent);
		border-radius: 999px;
	}
</style>
