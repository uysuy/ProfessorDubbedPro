<script lang="ts">
	/**
	 * Separate episodes picker — keeps the main Video Gallery list intact.
	 */
	import { LoaderCircle, Film, Download, ChevronRight } from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Input } from '$lib/components/ui/input/index.js';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import {
		formatSecondsClock,
		resolveMediaLink,
		type MediaCandidate
	} from '$lib/utils/link-import';

	type Props = {
		open?: boolean;
		series: MediaCandidate | null;
		onOpenChange?: (open: boolean) => void;
		/** User picked an episode → parent continues to download options. */
		onPickEpisode?: (episode: MediaCandidate) => void;
	};

	let {
		open = $bindable(false),
		series = null,
		onOpenChange,
		onPickEpisode
	}: Props = $props();

	let busy = $state(false);
	let loadingMore = $state(false);
	let error = $state<string | null>(null);
	let episodes = $state<MediaCandidate[]>([]);
	let selected = $state<MediaCandidate | null>(null);
	let filter = $state('');
	let nextStart = $state(1);
	let hasMore = $state(true);
	let loadToken = 0;

	const filtered = $derived.by(() => {
		const q = filter.trim().toLowerCase();
		if (!q) return episodes;
		return episodes.filter((e) => {
			const hay = `${e.title} ${e.uploader ?? ''}`.toLowerCase();
			return hay.includes(q);
		});
	});

	$effect(() => {
		if (open && series?.webpageUrl) {
			void loadFirstPage(series.webpageUrl);
		}
		if (!open) {
			loadToken += 1;
			episodes = [];
			selected = null;
			error = null;
			filter = '';
			nextStart = 1;
			hasMore = true;
			busy = false;
			loadingMore = false;
		}
	});

	function setOpen(v: boolean) {
		open = v;
		onOpenChange?.(v);
	}

	async function loadFirstPage(url: string) {
		const token = ++loadToken;
		busy = true;
		error = null;
		episodes = [];
		selected = null;
		nextStart = 1;
		hasMore = true;
		try {
			const pageSize = 40;
			const result = await resolveMediaLink(url, {
				playlistStart: 1,
				playlistEnd: pageSize
			});
			if (token !== loadToken) return;
			episodes = result.entries.map((e) => ({ ...e, kind: e.kind || 'video' }));
			nextStart = pageSize + 1;
			if (result.entries.length < pageSize / 2) hasMore = false;
			selected = episodes[0] ?? null;
		} catch (e) {
			if (token !== loadToken) return;
			error = e instanceof Error ? e.message : String(e);
			episodes = [];
		} finally {
			if (token === loadToken) busy = false;
		}
	}

	async function loadMore() {
		if (!series?.webpageUrl || !hasMore || loadingMore || busy) return;
		loadingMore = true;
		error = null;
		try {
			const pageSize = 40;
			const start = Math.max(1, nextStart);
			const end = start + pageSize - 1;
			const result = await resolveMediaLink(series.webpageUrl, {
				playlistStart: start,
				playlistEnd: end
			});
			const seen = new Set(episodes.map((e) => e.id + '|' + e.webpageUrl));
			const added = result.entries.filter((e) => !seen.has(e.id + '|' + e.webpageUrl));
			episodes = [...episodes, ...added.map((e) => ({ ...e, kind: e.kind || 'video' }))];
			nextStart = end + 1;
			if (added.length === 0 || result.entries.length < pageSize / 2) hasMore = false;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			hasMore = false;
		} finally {
			loadingMore = false;
		}
	}

	function confirm() {
		if (!selected) return;
		onPickEpisode?.(selected);
		setOpen(false);
	}
</script>

<Dialog.Root bind:open={open} onOpenChange={setOpen}>
	<Dialog.Content
		class="flex max-h-[min(36rem,88vh)] w-[min(32rem,calc(100vw-1.5rem))] flex-col gap-3 overflow-hidden sm:max-w-lg"
		escapeKeydownBehavior={busy ? 'ignore' : 'close'}
		interactOutsideBehavior={busy ? 'ignore' : 'close'}
	>
		<Dialog.Header class="shrink-0 space-y-1 text-left">
			<Dialog.Title class="flex items-center gap-2 text-base">
				<Film class="size-4 text-primary" />
				Episodes
			</Dialog.Title>
			<Dialog.Description class="line-clamp-2 text-[12px] text-muted-foreground">
				{series?.title || 'Series'}
				{#if series?.uploader}
					· {series.uploader}
				{/if}
			</Dialog.Description>
		</Dialog.Header>

		<Input
			class="h-8 shrink-0 text-[12px]"
			placeholder="Filter episodes…"
			bind:value={filter}
			disabled={busy || !episodes.length}
		/>

		<div
			class="min-h-0 flex-1 space-y-1 overflow-y-auto rounded-lg border border-border/60 bg-muted/10 p-2"
			role="listbox"
			aria-label="Episode list"
			onscroll={(e) => {
				const el = e.currentTarget;
				if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) void loadMore();
			}}
		>
			{#if busy && !episodes.length}
				<div class="grid place-items-center gap-2 px-2 py-10 text-muted-foreground">
					<LoaderCircle class="size-5 animate-spin text-primary" />
					<span class="text-[11px]">Loading episodes…</span>
				</div>
			{:else if filtered.length}
				{#each filtered as ep (ep.id + ep.webpageUrl)}
					{@const active = selected?.webpageUrl === ep.webpageUrl}
					<button
						type="button"
						role="option"
						aria-selected={active}
						class="flex w-full gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors
							{active
							? 'border-primary/50 bg-primary/10'
							: 'border-transparent hover:border-border/70 hover:bg-muted/40'}"
						onclick={() => (selected = ep)}
						ondblclick={() => {
							selected = ep;
							confirm();
						}}
					>
						<div
							class="relative h-12 w-[4.75rem] shrink-0 overflow-hidden rounded-md bg-muted/50 ring-1 ring-border/50"
						>
							{#if ep.thumbnail}
								<img
									src={ep.thumbnail}
									alt=""
									class="size-full object-cover"
									loading="lazy"
									referrerpolicy="no-referrer"
								/>
							{:else}
								<div class="grid size-full place-items-center text-muted-foreground">
									<Film class="size-3.5 opacity-60" />
								</div>
							{/if}
							{#if ep.durationS != null}
								<span
									class="absolute right-0.5 bottom-0.5 rounded bg-black/75 px-1 font-mono text-[9px] text-white"
								>
									{formatSecondsClock(ep.durationS)}
								</span>
							{/if}
						</div>
						<span class="min-w-0 flex-1">
							<span class="line-clamp-2 text-[12px] font-medium text-foreground">{ep.title}</span>
							<span class="mt-0.5 block truncate text-[10px] text-muted-foreground">
								{ep.uploader || ep.site}
							</span>
						</span>
						<ChevronRight class="mt-1 size-3.5 shrink-0 text-muted-foreground" />
					</button>
				{/each}
				<div class="px-1 py-2 text-center">
					{#if loadingMore}
						<span class="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
							<LoaderCircle class="size-3.5 animate-spin" /> Loading more…
						</span>
					{:else if hasMore}
						<Button
							variant="outline"
							size="sm"
							class="h-7 text-[11px]"
							onclick={() => void loadMore()}
						>
							Load more
						</Button>
					{:else}
						<span class="text-[10px] text-muted-foreground">{episodes.length} episodes</span>
					{/if}
				</div>
			{:else}
				<div class="px-3 py-8 text-center text-[11px] text-muted-foreground">
					{#if error}
						<p class="text-destructive">{error}</p>
					{:else}
						<p>No episodes found for this series.</p>
					{/if}
				</div>
			{/if}
		</div>

		{#if error && episodes.length}
			<p class="shrink-0 text-[11px] text-destructive">{error}</p>
		{/if}

		<Dialog.Footer class="shrink-0 gap-2 sm:justify-end">
			<Button variant="outline" size="sm" disabled={busy} onclick={() => setOpen(false)}>
				Close
			</Button>
			<Button size="sm" disabled={!selected || busy} onclick={confirm}>
				<Download class="size-3.5" />
				Use episode
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
