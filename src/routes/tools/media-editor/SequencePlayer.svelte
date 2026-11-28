<script lang="ts">
	import Icon from '@iconify/svelte';
	import { onDestroy, untrack } from 'svelte';
	import { formatTime, type MediaKind } from './media-edit';
	import { clipOffsets, locate, totalLength, type Clip } from './sequence';
	import type { Material } from './types';

	let {
		kind,
		clips,
		materials,
		playhead = $bindable(),
		playing = $bindable(false)
	}: {
		kind: MediaKind;
		clips: Clip[];
		materials: Map<number, Material>;
		playhead: number;
		/** 再生中か（シーケンスの再生ボタンの表示に使う） */
		playing?: boolean;
	} = $props();

	let media = $state<HTMLMediaElement | undefined>();
	let index = -1;
	/** 読み込み・シークの呼び出しが重なったとき、古いものを捨てるための番号 */
	let token = 0;

	const total = $derived(totalLength(clips));

	/** 素材を読み込み（必要なら）、素材の time 秒の位置を表示する */
	async function show(url: string, time: number): Promise<boolean> {
		const el = media;
		if (!el) return false;
		const mine = ++token;
		if (el.getAttribute('src') !== url) {
			el.setAttribute('src', url);
			await new Promise<void>((resolve) => {
				el.addEventListener('loadedmetadata', () => resolve(), { once: true });
				el.addEventListener('error', () => resolve(), { once: true });
			});
		}
		if (mine !== token) return false;
		el.currentTime = time;
		return true;
	}

	// 再生中にシーケンスを編集したら止める（区間の番号がずれるため）
	$effect(() => {
		void clips;
		untrack(() => {
			if (playing) stop();
		});
	});

	// 停止中は再生位置に合わせて表示する（シークバー代わり）
	$effect(() => {
		const t = playhead;
		const list = clips;
		if (untrack(() => playing)) return;
		untrack(() => {
			const found = locate(list, t);
			const material = found && materials.get(list[found.index].materialId);
			if (found && material) {
				index = found.index;
				void show(material.url, found.sourceTime);
			}
		});
	});

	function stop() {
		clearInterval(timer);
		media?.pause();
		playing = false;
	}

	/** 区間を切り替えている間（読み込み・シーク中）は、終わりの判定をしない */
	let switching = false;
	let timer: ReturnType<typeof setInterval> | undefined;
	/** tick が最後に書いた再生位置。これと違えば、タイムラインでシークされたとみなす */
	let written = 0;

	function setPlayhead(t: number) {
		written = t;
		playhead = t;
	}

	async function startClip(i: number, time: number) {
		const clip = clips[i];
		const material = clip && materials.get(clip.materialId);
		if (!material || !media) return stop();
		index = i;
		switching = true;
		const shown = await show(material.url, time);
		switching = false;
		if (!shown || !playing) return;
		await media.play().catch(() => stop());
	}

	/**
	 * 再生中の位置を進め、区間の終わりで次へ切り替える。非表示のタブでも止まらないよう
	 * requestAnimationFrame ではなく setInterval で呼ぶ（非表示中は間隔が延び、終わりの判定が遅れうる）
	 */
	function tick() {
		const el = media;
		const clip = clips[index];
		if (!playing || !el || !clip || switching) return;
		const offsets = clipOffsets(clips);
		if (Math.abs(playhead - written) > 0.05) {
			// 再生中にタイムラインで再生位置を動かした
			const found = locate(clips, playhead);
			if (!found) return stop();
			written = playhead;
			void startClip(found.index, found.sourceTime);
			return;
		}
		if (el.currentTime >= clip.end - 0.02 || el.ended) {
			const next = clips[index + 1];
			if (!next) {
				stop();
				setPlayhead(total);
				return;
			}
			setPlayhead(offsets[index + 1]);
			// 同じ素材で続いている区間なら、そのまま再生を続ける
			if (next.materialId === clip.materialId && Math.abs(next.start - clip.end) < 0.05) index += 1;
			else void startClip(index + 1, next.start);
		} else {
			setPlayhead(offsets[index] + Math.max(0, el.currentTime - clip.start));
		}
	}

	async function play() {
		if (!clips.length) return;
		const start = playhead >= total - 0.01 ? 0 : playhead;
		const found = locate(clips, start);
		if (!found) return;
		playing = true;
		setPlayhead(start);
		await startClip(found.index, found.sourceTime);
		if (playing) {
			clearInterval(timer);
			timer = setInterval(tick, 30);
		}
	}

	/** 再生と一時停止を切り替える（シーケンスの再生ボタンからも呼ぶ） */
	export function toggle() {
		if (playing) stop();
		else void play();
	}

	onDestroy(() => clearInterval(timer));
</script>

<div class="rounded-lg border border-gray-200 bg-white p-3">
	{#if kind === 'video'}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video bind:this={media} playsinline class="mb-2 max-h-80 w-full rounded bg-black"></video>
	{:else}
		<audio bind:this={media} class="hidden"></audio>
	{/if}
	<div class="flex items-center gap-3">
		<button
			onclick={toggle}
			disabled={!clips.length}
			aria-label={playing ? '一時停止' : 'シーケンスを再生'}
			class="rounded-full bg-blue-600 p-2 text-white hover:bg-blue-700 disabled:opacity-40"
		>
			<Icon icon={playing ? 'mdi:pause' : 'mdi:play'} class="h-5 w-5" />
		</button>
		<span class="font-mono text-sm text-gray-700">{formatTime(playhead)} / {formatTime(total)}</span
		>
		<span class="text-xs text-gray-500"
			>プレビューはノイズ軽減前の音です（素材の「試聴」で確認できます）</span
		>
	</div>
</div>
