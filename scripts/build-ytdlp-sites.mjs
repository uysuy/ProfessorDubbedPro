/**
 * Build src/lib/data/ytdlp-sites.json from yt-dlp --list-extractors output.
 * Usage: node scripts/build-ytdlp-sites.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const rawPath = join(__dirname, 'ytdlp-extractors-raw.txt');
const outDir = join(root, 'src', 'lib', 'data');
const outPath = join(outDir, 'ytdlp-sites.json');

/** Known SearchInfoExtractor prefixes (yt-dlp IE descriptions). */
const SEARCH_KEYS = {
	youtube: 'ytsearch',
	BiliBiliSearch: 'bilisearch',
	bilibili: 'bilisearch',
	nicovideo: 'nicosearch',
	soundcloud: 'scsearch',
	'video.google': 'gvsearch',
	yahoo: 'yvsearch',
	rokfin: 'rkfnsearch',
	prxseries: 'prxseries',
	prxstories: 'prxstories'
};

/** Default browse query when a site with native search is selected. */
const DEFAULT_QUERIES = {
	youtube: 'chinese drama full episode',
	bilibili: '电视剧',
	nicovideo: 'アニメ',
	soundcloud: 'podcast',
	'video.google': 'movie trailer',
	yahoo: 'movie',
	dailymotion: 'chinese drama',
	wetv: ''
};

/** Curated browse seeds (not search) for sites with catalog/channel APIs. */
const BROWSE_SEEDS = {
	wetv: {
		mode: 'catalog',
		seed: 'https://wetv.vip/en/channel/10262',
		moreSeeds: [
			'https://wetv.vip/en/channel/10002',
			'https://wetv.vip/en/channel/10003',
			'https://wetv.vip/en/channel/10100',
			'https://wetv.vip/en/channel/10200'
		],
		pageSize: 40
	},
	dailymotion: {
		mode: 'playlist',
		seed: 'https://www.dailymotion.com/search/chinese%20drama/videos',
		moreSeeds: [
			'https://www.dailymotion.com/search/c-drama/videos',
			'https://www.dailymotion.com/search/chinese%20series/videos'
		],
		pageSize: 24
	}
};

const PINNED = [
	'youtube',
	'wetv',
	'bilibili',
	'dailymotion',
	'vimeo',
	'tiktok',
	'douyin',
	'nicovideo',
	'soundcloud',
	'twitter',
	'facebook',
	'instagram',
	'twitch'
];

function findYtdlp() {
	const binaries = join(root, 'src-tauri', 'binaries');
	const candidates = [
		join(binaries, 'yt-dlp-x86_64-pc-windows-msvc.exe'),
		join(binaries, 'yt-dlp-aarch64-pc-windows-msvc.exe'),
		join(binaries, 'yt-dlp-x86_64-unknown-linux-gnu'),
		join(binaries, 'yt-dlp-aarch64-unknown-linux-gnu'),
		join(binaries, 'yt-dlp-x86_64-apple-darwin'),
		join(binaries, 'yt-dlp-aarch64-apple-darwin'),
		join(binaries, 'yt-dlp.exe'),
		join(binaries, 'yt-dlp')
	];
	return candidates.find((p) => existsSync(p)) ?? null;
}

function loadExtractorLines() {
	const ytdlp = findYtdlp();
	if (ytdlp) {
		const out = execFileSync(ytdlp, ['--list-extractors'], {
			encoding: 'utf8',
			maxBuffer: 8 * 1024 * 1024
		});
		return out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
	}
	if (existsSync(rawPath)) {
		return readFileSync(rawPath, 'utf8')
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);
	}
	throw new Error('No yt-dlp binary or scripts/ytdlp-extractors-raw.txt found.');
}

function baseName(ie) {
	const clean = ie.replace(/\s*\(CURRENTLY BROKEN\)\s*$/i, '').trim();
	// BiliBiliSearch → BiliBili; FooSearch → Foo
	if (/Search$/i.test(clean) && !clean.includes(':')) {
		return clean.replace(/Search$/i, '');
	}
	// Collapse WeTV extractor variants into one gallery site.
	if (/^wetv/i.test(clean) || /^WeTv/i.test(clean)) {
		return 'wetv';
	}
	const idx = clean.indexOf(':');
	return idx >= 0 ? clean.slice(0, idx) : clean;
}

function isBroken(ie) {
	return /\(CURRENTLY BROKEN\)/i.test(ie);
}

function isSearchIe(ie) {
	const lower = ie.toLowerCase();
	return lower.includes('search') || /Search$/.test(ie);
}

function resolveSearchKey(base, members) {
	if (SEARCH_KEYS[base]) return SEARCH_KEYS[base];
	const lower = base.toLowerCase();
	if (SEARCH_KEYS[lower]) return SEARCH_KEYS[lower];
	for (const m of members) {
		if (/^youtube:search$/i.test(m)) return 'ytsearch';
		if (/BiliBiliSearch/i.test(m)) return 'bilisearch';
		if (/^nicovideo:search$/i.test(m)) return 'nicosearch';
		if (/^soundcloud:search$/i.test(m)) return 'scsearch';
		if (/^video\.google:search$/i.test(m)) return 'gvsearch';
		if (/^yahoo:search$/i.test(m)) return 'yvsearch';
		if (/^rokfin:search$/i.test(m)) return 'rkfnsearch';
		if (/^dailymotion:search$/i.test(m)) return null; // URL search only
	}
	return null;
}

function guessHomeUrl(id) {
	const known = {
		youtube: 'https://www.youtube.com/',
		wetv: 'https://wetv.vip/en/',
		BiliBili: 'https://www.bilibili.com/',
		bilibili: 'https://www.bilibili.com/',
		dailymotion: 'https://www.dailymotion.com/',
		vimeo: 'https://vimeo.com/',
		tiktok: 'https://www.tiktok.com/',
		Douyin: 'https://www.douyin.com/',
		douyin: 'https://www.douyin.com/',
		nicovideo: 'https://www.nicovideo.jp/',
		soundcloud: 'https://soundcloud.com/',
		twitter: 'https://x.com/',
		facebook: 'https://www.facebook.com/',
		Instagram: 'https://www.instagram.com/',
		twitch: 'https://www.twitch.tv/',
		'56.com': 'https://www.56.com/',
		'9gag': 'https://9gag.com/',
		'video.google': 'https://www.google.com/videohp'
	};
	if (known[id]) return known[id];
	const lower = id.toLowerCase();
	if (known[lower]) return known[lower];
	// Extractor ids like `56.com` / `24tv.ua` are already domains.
	if (id.includes('.')) {
		const host = id.replace(/^www\./i, '');
		return `https://www.${host}/`;
	}
	return `https://www.${lower}.com/`;
}

function main() {
	const lines = loadExtractorLines();
	/** @type {Map<string, { id: string, extractors: string[], broken: boolean }>} */
	const map = new Map();

	for (const line of lines) {
		if (!line || line === 'generic') continue;
		const broken = isBroken(line);
		const clean = line.replace(/\s*\(CURRENTLY BROKEN\)\s*$/i, '').trim();
		const base = baseName(clean);
		if (!base) continue;
		const id = base;
		let g = map.get(id);
		if (!g) {
			g = { id, extractors: [], broken: false };
			map.set(id, g);
		}
		g.extractors.push(clean);
		if (broken) g.broken = true;
	}

	// Ensure wetv appears even if not in extractor list under that name
	if (!map.has('wetv') && !map.has('WeTV')) {
		map.set('wetv', { id: 'wetv', extractors: ['wetv'], broken: false });
	}

	const sites = [...map.values()]
		.filter((g) => !g.broken || g.extractors.some((e) => !isBroken(e)))
		.map((g) => {
			const searchKey = resolveSearchKey(g.id, g.extractors);
			const browse = BROWSE_SEEDS[g.id.toLowerCase()] ?? null;
			const homeUrl = guessHomeUrl(g.id);
			// Never default to Google Video — that produced junk 1-hit "googlesearch" rows.
			const effectiveSearchKey = searchKey;
			const canBrowse = Boolean(searchKey) || Boolean(browse) || Boolean(homeUrl);
			const defaultQuery =
				DEFAULT_QUERIES[g.id] ??
				DEFAULT_QUERIES[g.id.toLowerCase()] ??
				'';
			return {
				id: g.id,
				label: g.id.toLowerCase() === 'wetv' ? 'WeTV' : g.id,
				searchKey: effectiveSearchKey,
				nativeSearch: Boolean(searchKey),
				hasSearch: Boolean(effectiveSearchKey),
				canBrowse,
				defaultQuery,
				browse,
				homeUrl,
				extractorCount: g.extractors.length
			};
		})
		.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));

	const pinned = PINNED.map((id) =>
		sites.find((s) => s.id.toLowerCase() === id.toLowerCase())
	).filter(Boolean);

	const payload = {
		generatedAt: new Date().toISOString(),
		source: 'yt-dlp --list-extractors',
		count: sites.length,
		pinned: pinned.map((s) => s.id),
		sites
	};

	mkdirSync(outDir, { recursive: true });
	writeFileSync(outPath, JSON.stringify(payload), 'utf8');
	console.log(`Wrote ${sites.length} sites → ${outPath}`);
	console.log(`With homeUrl: ${sites.filter((s) => s.homeUrl).length}`);
	console.log(`Native search: ${sites.filter((s) => s.nativeSearch).length}`);
}

main();
