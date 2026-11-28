<script lang="ts">
	import Icon from '@iconify/svelte';
	import { onDestroy, untrack } from 'svelte';
	import { fitFades, formatTime, type MediaKind } from './media-edit';
	import { clipOffsets, locate, totalLength, type Clip } from './sequence';
	import { orientStyle, processedAudioUrl, type Material } from './types';
	import { resumePlayback, setPlaybackGain } from './playback-gain';
	import { claimPlayback, releasePlayback } from './exclusive-playback';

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

	/** 動画でノイズ軽減後の音を流すときに、映像と同期させるずれの上限（秒） */
	const MAX_DRIFT = 0.15;

	let media = $state<HTMLMediaElement | undefined>();
	/** 動画のとき、ノイズ軽減後の音を映像と並べて流す（映像は消音にする） */
	let dub = $state<HTMLAudioElement | undefined>();
	let dubbing = false;
	/** フェード中の音量・明るさ（0〜1） */
	let fade = $state(1);
	/** 表示中の素材。向きの設定を変えたら、すぐ見た目に反映する */
	let shownId = $state<number | null>(null);
	const orient = $derived.by(() => {
		const m = shownId === null ? undefined : materials.get(shownId);
		return kind === 'video' && m
			? orientStyle(m.video, m.probe?.width ?? null, m.probe?.height ?? null)
			: '';
	});
	let index = -1;
	/** 読み込み・シークの呼び出しが重なったとき、古いものを捨てるための番号 */
	let token = 0;

	const total = $derived(totalLength(clips));
	/** 軽減後の音を作成中の素材を含むか */
	const pending = $derived(
		clips.some((c) => {
			const m = materials.get(c.materialId);
			return m !== undefined && m.previewing && processedAudioUrl(m) === null;
		})
	);
	/** 各区間で流す音。再生中に変わったら（設定の変更・軽減後の音の完成）、今の位置から流し直す */
	const audioKey = $derived(
		clips
			.map((c) => {
				const m = materials.get(c.materialId);
				return m ? (processedAudioUrl(m) ?? m.url) : '';
			})
			.join('|')
	);

	$effect(() => {
		void audioKey;
		untrack(() => {
			if (!playing || switching || !media || !clips[index]) return;
			void startClip(index, media.currentTime);
		});
	});

	async function load(el: HTMLMediaElement, url: string) {
		if (el.getAttribute('src') === url) return;
		el.setAttribute('src', url);
		await new Promise<void>((resolve) => {
			el.addEventListener('loadedmetadata', () => resolve(), { once: true });
			el.addEventListener('error', () => resolve(), { once: true });
		});
	}

	/**
	 * 素材を読み込み（必要なら）、素材の time 秒の位置を表示する。ノイズ軽減後の音があれば、
	 * 音声はそれに差し替え、動画は映像を消音にして軽減後の音を並べて流す
	 */
	async function show(material: Material, time: number): Promise<boolean> {
		const el = media;
		if (!el) return false;
		const mine = ++token;
		// 読み込みを待つ間に、前の区間の軽減後の音が鳴り続けないよう先に止める
		dub?.pause();
		dubbing = false;
		const processed = processedAudioUrl(material);
		const withDub = kind === 'video' && processed !== null && dub !== undefined;
		await Promise.all([
			load(el, kind === 'audio' ? (processed ?? material.url) : material.url),
			withDub && dub ? load(dub, processed) : null
		]);
		if (mine !== token) return false;
		el.currentTime = time;
		el.muted = withDub;
		dubbing = withDub;
		shownId = material.id;
		if (withDub && dub) dub.currentTime = time;
		else dub?.pause();
		return true;
	}

	/** 表示中の素材の音量の倍率。処理後の音には含めず、再生しながらかける（変えるとすぐ反映される） */
	const gain = $derived((shownId === null ? undefined : materials.get(shownId))?.audio.gain ?? 1);
	$effect(() => {
		if (media) setPlaybackGain(media, gain);
		if (dub) setPlaybackGain(dub, gain);
	});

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
				void show(material, found.sourceTime);
			}
		});
	});

	/** ほかの再生が始まったときに、このプレビューを止める */
	const stopSelf = () => stop();

	function stop() {
		releasePlayback(stopSelf);
		clearInterval(timer);
		media?.pause();
		dub?.pause();
		playing = false;
		fade = 1;
		if (media) media.volume = 1;
		if (dub) dub.volume = 1;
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
		const shown = await show(material, time);
		switching = false;
		if (!shown || !playing) return;
		// 再生を始める前にフェードの音量にしておく（次の tick まで全音量で鳴らさない）
		applyFade(clip, time);
		setPlaybackGain(media, material.audio.gain);
		if (dubbing && dub) setPlaybackGain(dub, material.audio.gain);
		await Promise.all([media.play(), dubbing ? dub?.play() : null]).catch(() => stop());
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
			applyFade(clip, el.currentTime);
		}
		// 映像と軽減後の音がずれたら、音を映像の位置に合わせる
		if (dubbing && dub && Math.abs(dub.currentTime - el.currentTime) > MAX_DRIFT)
			dub.currentTime = el.currentTime;
	}

	/** 区間のフェードを、音量（と動画の明るさ）で再現する */
	function applyFade(clip: Clip, time: number) {
		// 書き出しと同じく、区間より長いフェードは比率を保って縮める
		const [fadeIn, fadeOut] = fitFades(clip.fadeIn, clip.fadeOut, clip.end - clip.start);
		let level = 1;
		if (fadeIn > 0) level = Math.min(level, (time - clip.start) / fadeIn);
		if (fadeOut > 0) level = Math.min(level, (clip.end - time) / fadeOut);
		fade = Math.max(0, Math.min(1, level));
		const target = dubbing ? dub : media;
		if (target) target.volume = fade;
	}

	async function play() {
		if (!clips.length) return;
		claimPlayback(stopSelf);
		// Safari では、再生ボタンの操作の中で同期的に動かさないと Web Audio が止まったままになる
		resumePlayback();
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
		<div class="mb-2 overflow-hidden rounded bg-black">
			<video
				bind:this={media}
				playsinline
				class="max-h-80 w-full"
				style="opacity: {fade}; transform: {orient}"
			></video>
		</div>
		<audio bind:this={dub} class="hidden"></audio>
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
		<span class="text-xs text-gray-500">
			{pending
				? '処理後の音を作成中の素材は、元の音で再生します'
				: 'ノイズ軽減・音量を設定した素材は、処理後の音で再生します'}
		</span>
	</div>
</div>
