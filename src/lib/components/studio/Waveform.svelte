<script lang="ts">
	/**
	 * Canvas waveform — far cheaper than hundreds of SVG <rect> nodes per clip.
	 */
	interface Props {
		peaks: number[];
		color?: string;
		class?: string;
	}

	let { peaks, color = 'var(--track-tts)', class: className = '' }: Props = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state();

	$effect(() => {
		const canvas = canvasEl;
		const data = peaks;
		if (!canvas || !data.length) return;

		const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
		const cssW = Math.max(1, canvas.clientWidth || data.length * 2);
		const cssH = Math.max(1, canvas.clientHeight || 28);
		const w = Math.max(1, Math.floor(cssW * dpr));
		const h = Math.max(1, Math.floor(cssH * dpr));
		if (canvas.width !== w) canvas.width = w;
		if (canvas.height !== h) canvas.height = h;

		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.clearRect(0, 0, w, h);

		const resolved = (() => {
			const m = /^var\(\s*(--[^)\s]+)\s*\)$/.exec(color.trim());
			if (!m) return color;
			const fromCanvas = getComputedStyle(canvas).getPropertyValue(m[1]!).trim();
			if (fromCanvas) return fromCanvas;
			return getComputedStyle(document.documentElement).getPropertyValue(m[1]!).trim() || '#6b8cae';
		})();
		ctx.fillStyle = resolved;

		const n = data.length;
		const gap = n > 200 ? 0.15 : n > 80 ? 0.25 : 0.35;
		const barW = Math.max(0.6 * dpr, w / n - gap * dpr);
		const mid = h / 2;

		for (let i = 0; i < n; i++) {
			const peak = data[i] ?? 0.1;
			const barH = Math.max(2 * dpr, peak * h * 0.92);
			const x = (i / n) * w;
			ctx.globalAlpha = 0.82 + peak * 0.18;
			ctx.fillRect(x, mid - barH / 2, barW, barH);
		}
		ctx.globalAlpha = 1;
	});
</script>

<canvas
	bind:this={canvasEl}
	class="pointer-events-none h-full w-full {className}"
	aria-hidden="true"
></canvas>
