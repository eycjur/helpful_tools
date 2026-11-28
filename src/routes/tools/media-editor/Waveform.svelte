<script lang="ts">
	import { PEAKS_PER_SECOND } from './waveform';

	/** Canvas の幅・高さの上限（ブラウザの上限より小さくしておく） */
	const MAX_CANVAS = 16384;

	let {
		levels,
		start,
		end,
		color = '#3b82f6'
	}: {
		/** 音量（0〜1）。null なら作成中（何も描かない） */
		levels: Float32Array | null;
		/** 素材の中で描く範囲（秒） */
		start: number;
		end: number;
		color?: string;
	} = $props();

	let canvas = $state<HTMLCanvasElement | undefined>();
	let width = $state(0);
	let height = $state(0);

	$effect(() => {
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx || !width || !height) return;
		// 拡大して幅が大きくなっても上限を超えないよう、描く幅を抑えて CSS で引き伸ばす
		const ratio = Math.min(window.devicePixelRatio || 1, MAX_CANVAS / width);
		const columns = Math.max(1, Math.floor(width * ratio));
		canvas.width = columns;
		canvas.height = Math.max(1, Math.round(height * Math.min(ratio, 2)));
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (!levels || end <= start) return;
		ctx.fillStyle = color;
		const from = start * PEAKS_PER_SECOND;
		const perColumn = ((end - start) * PEAKS_PER_SECOND) / columns;
		for (let x = 0; x < columns; x++) {
			// 1列に入る点のうち最大のものを、下から上へ描く
			let max = 0;
			const a = Math.floor(from + x * perColumn);
			const b = Math.max(a + 1, Math.floor(from + (x + 1) * perColumn));
			for (let i = a; i < b && i < levels.length; i++) if (levels[i] > max) max = levels[i];
			const h = Math.max(1, max * canvas.height);
			ctx.fillRect(x, canvas.height - h, 1, h);
		}
	});
</script>

<div class="h-full w-full" bind:clientWidth={width} bind:clientHeight={height}>
	<canvas bind:this={canvas} class="block h-full w-full" aria-hidden="true"></canvas>
</div>
