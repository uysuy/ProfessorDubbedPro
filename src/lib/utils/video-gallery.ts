/**
 * Video Gallery site catalog — built from `yt-dlp --list-extractors`
 * (see scripts/build-ytdlp-sites.mjs). 1000+ supported websites.
 *
 * Rich multi-title browsing:
 * - WeTV / YouTube / Dailymotion → curated category chips + yt-dlp
 * - Other sites → homepage HTML scrape (`sitecatalog:`) for real page titles
 *   (yt-dlp only supports individual video URLs on most extractors — not site roots)
 */
import catalog from '$lib/data/ytdlp-sites.json';

export type GalleryBrowseSeed = {
	mode: 'catalog' | 'playlist' | 'search';
	seed: string;
	moreSeeds?: string[];
	pageSize?: number;
};

export type GallerySite = {
	id: string;
	label: string;
	searchKey: string | null;
	nativeSearch: boolean;
	hasSearch: boolean;
	canBrowse: boolean;
	defaultQuery: string;
	browse: GalleryBrowseSeed | null;
	/** Homepage used for in-app shelf scrape when yt-dlp has no catalog. */
	homeUrl?: string | null;
	extractorCount: number;
};

/** Category chip under the website dropdown (restores the old multi-movie shelves). */
export type GalleryCategory = {
	id: string;
	label: string;
	description: string;
	/** Site id this category belongs to (`youtube`, `wetv`, …). */
	siteId: string;
	seed: string;
	mode: 'catalog' | 'playlist' | 'search';
	moreSeeds?: string[];
	pageSize?: number;
};

export const GALLERY_SITE_COUNT = catalog.count as number;
export const GALLERY_SITES: GallerySite[] = catalog.sites as GallerySite[];
export const GALLERY_PINNED_IDS: string[] = (catalog.pinned as string[]) ?? [];

const byId = new Map(GALLERY_SITES.map((s) => [s.id.toLowerCase(), s]));

export function gallerySiteById(id: string | null | undefined): GallerySite | null {
	if (!id) return null;
	return byId.get(id.toLowerCase()) ?? GALLERY_SITES.find((s) => s.id === id) ?? null;
}

export function galleryPinnedSites(): GallerySite[] {
	const out: GallerySite[] = [];
	for (const id of GALLERY_PINNED_IDS) {
		const s = gallerySiteById(id);
		if (s) out.push(s);
	}
	return out;
}

/** Filter sites for the dropdown (label / id substring). Caps results for UI. */
export function filterGallerySites(query: string, limit = 80): GallerySite[] {
	const q = query.trim().toLowerCase();
	if (!q) {
		const pinned = galleryPinnedSites();
		const rest = GALLERY_SITES.filter(
			(s) => !pinned.some((p) => p.id.toLowerCase() === s.id.toLowerCase())
		).slice(0, Math.max(0, limit - pinned.length));
		return [...pinned, ...rest];
	}
	const scored: { s: GallerySite; score: number }[] = [];
	for (const s of GALLERY_SITES) {
		const id = s.id.toLowerCase();
		const label = s.label.toLowerCase();
		if (id === q || label === q) {
			scored.push({ s, score: 0 });
		} else if (id.startsWith(q) || label.startsWith(q)) {
			scored.push({ s, score: 1 });
		} else if (id.includes(q) || label.includes(q)) {
			scored.push({ s, score: 2 });
		}
	}
	scored.sort(
		(a, b) =>
			a.score - b.score ||
			a.s.label.localeCompare(b.s.label, undefined, { sensitivity: 'base' })
	);
	return scored.slice(0, limit).map((x) => x.s);
}

export const DEFAULT_GALLERY_SITE_ID = 'wetv';

const WETV_CH = {
	top: 'https://wetv.vip/en/channel/10262',
	popular: 'https://wetv.vip/en/channel/10002',
	romance: 'https://wetv.vip/en/channel/10003',
	fantasy: 'https://wetv.vip/en/channel/10100',
	more: 'https://wetv.vip/en/channel/10200'
} as const;

function wetvMore(...exclude: string[]): string[] {
	return Object.values(WETV_CH).filter((u) => !exclude.includes(u));
}

/**
 * Curated category shelves — these are what filled the gallery with many titles
 * before the all-sites dropdown. Pick a website, then a category.
 */
export const GALLERY_CATEGORIES: GalleryCategory[] = [
	{
		id: 'wetv-top',
		label: 'Top Hits',
		description: 'Soul Land, Perfect World, and current WeTV hits',
		siteId: 'wetv',
		seed: WETV_CH.top,
		mode: 'catalog',
		moreSeeds: wetvMore(WETV_CH.top),
		pageSize: 40
	},
	{
		id: 'wetv-popular',
		label: 'Popular',
		description: 'Large WeTV catalog — open a title for episodes',
		siteId: 'wetv',
		seed: WETV_CH.popular,
		mode: 'catalog',
		moreSeeds: wetvMore(WETV_CH.popular),
		pageSize: 40
	},
	{
		id: 'wetv-romance',
		label: 'Romance',
		description: 'Romance and contemporary dramas',
		siteId: 'wetv',
		seed: WETV_CH.romance,
		mode: 'catalog',
		moreSeeds: wetvMore(WETV_CH.romance),
		pageSize: 40
	},
	{
		id: 'wetv-fantasy',
		label: 'Fantasy & Action',
		description: 'Cultivation, wuxia, and action series',
		siteId: 'wetv',
		seed: WETV_CH.fantasy,
		mode: 'catalog',
		moreSeeds: wetvMore(WETV_CH.fantasy),
		pageSize: 40
	},
	{
		id: 'wetv-more',
		label: 'More titles',
		description: 'Extra WeTV shelf for browsing',
		siteId: 'wetv',
		seed: WETV_CH.more,
		mode: 'catalog',
		moreSeeds: wetvMore(WETV_CH.more),
		pageSize: 40
	},
	{
		id: 'yt-cdrama-eps',
		label: 'C-drama episodes',
		description: 'Full Chinese drama episodes with English subs',
		siteId: 'youtube',
		seed: 'chinese drama full episode eng sub',
		mode: 'search',
		pageSize: 24
	},
	{
		id: 'yt-short-drama',
		label: 'Short drama',
		description: 'Vertical / short Chinese dramas (full)',
		siteId: 'youtube',
		seed: 'chinese short drama eng sub full',
		mode: 'search',
		pageSize: 24
	},
	{
		id: 'yt-cdrama-box',
		label: 'Cdrama BOX',
		description: 'Channel uploads (episode-style cuts)',
		siteId: 'youtube',
		seed: 'https://www.youtube.com/channel/UC1RMpjsUQcBuel6-GIeV9Cw/videos',
		mode: 'playlist',
		pageSize: 24
	},
	{
		id: 'yt-romantic',
		label: 'Romantic C-drama',
		description: 'Romance-focused episode search',
		siteId: 'youtube',
		seed: 'chinese romantic drama full episode eng sub',
		mode: 'search',
		pageSize: 24
	},
	{
		id: 'dm-drama',
		label: 'Drama search',
		description: 'Dailymotion search (may be empty by region)',
		siteId: 'dailymotion',
		seed: 'https://www.dailymotion.com/search/chinese%20drama/videos',
		mode: 'playlist',
		pageSize: 24,
		moreSeeds: [
			'https://www.dailymotion.com/search/c-drama/videos',
			'https://www.dailymotion.com/search/chinese%20series/videos'
		]
	},
	{
		id: 'bili-drama',
		label: '电视剧',
		description: 'Bilibili drama search',
		siteId: 'BiliBili',
		seed: '电视剧 完整',
		mode: 'search',
		pageSize: 24
	}
];

export const DEFAULT_GALLERY_CATEGORY_ID = 'wetv-top';

export function galleryCategoriesForSite(siteId: string | null | undefined): GalleryCategory[] {
	if (!siteId) return [];
	const id = siteId.toLowerCase();
	return GALLERY_CATEGORIES.filter((c) => c.siteId.toLowerCase() === id);
}

export function galleryCategoryById(id: string): GalleryCategory | undefined {
	return GALLERY_CATEGORIES.find((c) => c.id === id);
}

/** True when the site can fill the gallery without a typed keyword. */
export function siteCanAutoBrowse(site: GallerySite | null): boolean {
	if (!site) return false;
	if (site.browse) return true;
	if (site.homeUrl) return true;
	if (site.nativeSearch && site.searchKey && site.searchKey !== 'gvsearch') return true;
	if (galleryCategoriesForSite(site.id).length > 0) return true;
	return false;
}

/** Build yt-dlp search query: `ytsearch24:…`, `gvsearch24:…`, etc. */
export function gallerySearchQuery(searchKey: string, seed: string, count: number): string {
	const n = Math.max(1, Math.min(100, Math.round(count)));
	const key = searchKey.replace(/:$/, '').trim() || 'ytsearch';
	const trimmed = seed.trim();
	const re = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\d*:`, 'i');
	if (re.test(trimmed)) {
		return trimmed.replace(re, `${key}${n}:`);
	}
	if (/^(ytsearch|bilisearch|nicosearch|scsearch|gvsearch|yvsearch|rkfnsearch)\d*:/i.test(trimmed)) {
		return trimmed.replace(
			/^(ytsearch|bilisearch|nicosearch|scsearch|gvsearch|yvsearch|rkfnsearch)\d*:/i,
			`${key}${n}:`
		);
	}
	return `${key}${n}:${trimmed}`;
}

export type GalleryBrowseRequest = {
	raw: string;
	mode: 'search' | 'playlist' | 'catalog';
	pageSize: number;
	moreSeeds?: string[];
	/** False = do not call yt-dlp yet; show empty + prompt. */
	shouldLoad: boolean;
	hint?: string;
};

/** Resolve what to load when a site/category is selected. */
export function galleryBrowseRequest(
	site: GallerySite,
	userQuery: string,
	pageSize = 24,
	category?: GalleryCategory | null
): GalleryBrowseRequest {
	const typed = userQuery.trim();

	// Pasted URL always wins.
	if (/^https?:\/\//i.test(typed)) {
		return {
			raw: typed,
			mode: 'playlist',
			pageSize,
			shouldLoad: true
		};
	}

	// Explicit category shelf (many titles).
	if (category && !typed) {
		return {
			raw: category.seed,
			mode: category.mode,
			pageSize: category.pageSize ?? pageSize,
			moreSeeds: category.moreSeeds,
			shouldLoad: true
		};
	}

	const browse = site.browse;
	if (browse && !typed) {
		return {
			raw: browse.seed,
			mode: browse.mode === 'search' ? 'search' : browse.mode,
			pageSize: browse.pageSize ?? pageSize,
			moreSeeds: browse.moreSeeds,
			shouldLoad: true
		};
	}

	if (browse?.mode === 'playlist' && typed) {
		const encoded = encodeURIComponent(typed);
		return {
			raw: `https://www.dailymotion.com/search/${encoded}/videos`,
			mode: 'playlist',
			pageSize: browse.pageSize ?? pageSize,
			moreSeeds: browse.moreSeeds,
			shouldLoad: true
		};
	}

	// Native site search with a real query (or site default when native).
	const nativeKey =
		site.nativeSearch && site.searchKey && site.searchKey !== 'gvsearch'
			? site.searchKey
			: null;

	if (nativeKey) {
		const seed = typed || site.defaultQuery.trim() || 'movie';
		return {
			raw: gallerySearchQuery(nativeKey, seed, pageSize),
			mode: 'search',
			pageSize,
			shouldLoad: true
		};
	}

	// Homepage scrape — real titles from the site (not Google Video).
	const home = (site.homeUrl ?? '').trim();
	if (home && !typed) {
		return {
			raw: `sitecatalog:${home}`,
			mode: 'catalog',
			pageSize,
			shouldLoad: true,
			hint: `Titles from the ${site.label} homepage. Double-click to preview. Paste a direct video URL if something is missing.`
		};
	}

	if (typed.length >= 2) {
		if (home) {
			return {
				raw: `sitecatalog:${home}`,
				mode: 'catalog',
				pageSize,
				shouldLoad: true,
				hint: `${site.label} has no keyword search in yt-dlp — showing the homepage shelf. Paste a video URL to open a specific title.`
			};
		}
		return {
			raw: '',
			mode: 'search',
			pageSize,
			shouldLoad: false,
			hint: `${site.label} has no keyword search. Paste a supported video URL from that site.`
		};
	}

	return {
		raw: '',
		mode: 'search',
		pageSize,
		shouldLoad: false,
		hint: `${site.label} has no built-in movie catalog. Paste a supported URL, or pick WeTV / YouTube / Dailymotion for category shelves.`
	};
}
