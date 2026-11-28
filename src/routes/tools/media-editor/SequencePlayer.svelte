<script lang="ts">
	import Icon from '@iconify/svelte';
	import { onDestroy, untrack } from 'svelte';
	import { fitFades, formatTime } from './media-edit';
	import { clipAt, clipLength, totalLength, type Clip, type TrackId } from './sequence';
	import { orientStyle, processedAudioUrl, type Material } from './types';
	import { resumePlayback, setPlaybackGain } from './playback-gain';
	import { claimPlayback, releasePlayback } from './exclusive-playback';

	let {
		clips,
		materials,
		playhead = $bindable(),
		playing = $bindable(false)
	}: {
		clips: Clip[];
		materials: Map<number, Material>;
		playhead: number;
		/** 再生中か（シーケンスの再生ボタンの表示に使う） */
		playing?: boolean;
	} = $props();

	/** 要素の位置が、シーケンスの時計からこれ以上ずれたら合わせ直す（秒） */
	const MAX_DRIFT = 0.25;

	let video = $state<HTMLVideoElement | undefined>();
	let audio1 = $state<HTMLAudioElement | undefined>();
	let audio2 = $state<HTMLAudioElement | undefined>();
	/** 映像トラックで表示中の区間（向き・フェードの表示に使う） */
	let shownVideo = $state<Clip | null>(null);
	let videoFade = $state(1);

	const total = $derived(totalLength(clips));
	const hasVideo = $derived(clips.some((c) => c.track === 'video'));
	const orient = $derived.by(() => {
		const m = shownVideo ? materials.get(shownVideo.materialId) : undefined;
		return m ? orientStyle(m.video, m.probe?.width ?? null, m.probe?.height ?? null) : '';
	});
	/** 処理後の音を作成中の素材を含むか */
	const pending = $derived(
		clips.some((c) => {
			const m = materials.get(c.materialId);
			return (
				c.track !== 'video' && m !== undefined && m.previewing && processedAudioUrl(m) === null
			);
		})
	);

	type Slot = { clipId: number | null; token: number };
	/** 要素ごとの読み込みの状態（表示には使わないのでリアクティブにしない） */
	const slots = new WeakMap<HTMLMediaElement, Slot>();

	function slotOf(el: HTMLMediaElement): Slot {
		let slot = slots.get(el);
		if (!slot) slots.set(el, (slot = { clipId: null, token: 0 }));
		return slot;
	}

	function urlOf(clip: Clip): string | null {
		const m = materials.get(clip.materialId);
		if (!m) return null;
		// 映像は元のファイル、音声は処理後の音があればそれ（動画の音も <audio> で流す）
		return clip.track === 'video' ? m.url : (processedAudioUrl(m) ?? m.url);
	}

	/** フェード中の音量・明るさ（0〜1）。書き出しと同じく、区間より長いフェードは比率を保って縮める */
	function fadeLevel(clip: Clip, t: number): number {
		const [fadeIn, fadeOut] = fitFades(clip.fadeIn, clip.fadeOut, clipLength(clip));
		const into = t - clip.at;
		let level = 1;
		if (fadeIn > 0) level = Math.min(level, into / fadeIn);
		if (fadeOut > 0) level = Math.min(level, (clipLength(clip) - into) / fadeOut);
		return Math.max(0, Math.min(1, level));
	}

	/** トラックの要素を、シーケンスの時刻 t に合わせる（区間の切り替え・シーク・ずれの補正・再生と停止） */
	function sync(el: HTMLMediaElement | undefined, track: TrackId, t: number, play: boolean) {
		if (!el) return;
		const slot = slotOf(el);
		const clip = clipAt(clips, track, t);
		const url = clip ? urlOf(clip) : null;
		if (track === 'video') {
			shownVideo = clip;
			videoFade = clip ? fadeLevel(clip, t) : 0;
		}
		if (!clip || !url) {
			// 読み込み中の区間が終わったら、その読み込み完了で再生を始めないようにする
			slot.token++;
			slot.clipId = null;
			if (!el.paused) el.pause();
			return;
		}
		const desired = clip.start + (t - clip.at);
		if (track !== 'video') {
			el.volume = fadeLevel(clip, t);
			setPlaybackGain(el, materials.get(clip.materialId)?.audio.gain ?? 1);
		}
		if (el.getAttribute('src') !== url) {
			const mine = ++slot.token;
			slot.clipId = clip.id;
			el.setAttribute('src', url);
			el.addEventListener(
				'loadedmetadata',
				() => {
					if (mine !== slot.token) return;
					// 読み込みを待つ間に時計が進んだ分も合わせる
					el.currentTime = clip.start + (clock() - clip.at);
					if (playing) void el.play().catch(() => {});
				},
				{ once: true }
			);
			return;
		}
		// 同じ素材で続く区間（分割した区間など）は素材の位置も続いているので、ずれたときだけシークする
		slot.clipId = clip.id;
		if (Math.abs(el.currentTime - desired) > MAX_DRIFT) el.currentTime = desired;
		if (play && el.paused) void el.play().catch(() => {});
		if (!play && !el.paused) el.pause();
	}

	function syncAll(t: number, play: boolean) {
		sync(video, 'video', t, play);
		sync(audio1, 'audio1', t, play);
		sync(audio2, 'audio2', t, play);
	}

	// 停止中は再生位置に合わせて表示する（シークバー代わり）。区間や素材の設定が変わったときも合わせ直す
	$effect(() => {
		const t = playhead;
		void clips;
		void materials;
		if (untrack(() => playing)) return;
		untrack(() => syncAll(t, false));
	});

	let timer: ReturnType<typeof setInterval> | undefined;
	/** 再生を始めた時のシーケンスの時刻と、そのときの performance.now() */
	let base = { t: 0, wall: 0 };
	/** tick が最後に書いた再生位置。これと違えば、タイムラインでシークされたとみなす */
	let written = 0;

	/** シーケンスの時計。映像・音声の要素ではなくこの時計を基準に、各トラックを合わせる（間があっても進むように） */
	function clock(): number {
		return playing ? base.t + (performance.now() - base.wall) / 1000 : playhead;
	}

	/** ほかの再生が始まったときに、このプレビューを止める */
	const stopSelf = () => stop();

	function stop() {
		releasePlayback(stopSelf);
		clearInterval(timer);
		playing = false;
		for (const el of [video, audio1, audio2]) el?.pause();
	}

	/**
	 * 時計で再生位置を進め、各トラックの要素を合わせる。非表示のタブでも止まらないよう
	 * requestAnimationFrame ではなく setInterval で呼ぶ（非表示中は間隔が延び、合わせ直しが遅れうる）
	 */
	function tick() {
		// 再生中にタイムラインで再生位置を動かしたら、そこから時計を進め直す
		if (Math.abs(playhead - written) > 0.05) base = { t: playhead, wall: performance.now() };
		const t = clock();
		if (t >= total) {
			stop();
			written = playhead = total;
			return;
		}
		written = playhead = t;
		syncAll(t, true);
	}

	function play() {
		if (!clips.length) return;
		claimPlayback(stopSelf);
		// Safari では、再生ボタンの操作の中で同期的に動かさないと Web Audio が止まったままになる
		resumePlayback();
		const start = playhead >= total - 0.01 ? 0 : playhead;
		base = { t: start, wall: performance.now() };
		written = playhead = start;
		playing = true;
		syncAll(start, true);
		clearInterval(timer);
		timer = setInterval(tick, 30);
	}

	/** 再生と一時停止を切り替える（シーケンスの再生ボタンからも呼ぶ） */
	export function toggle() {
		if (playing) stop();
		else play();
	}

	onDestroy(() => {
		clearInterval(timer);
		releasePlayback(stopSelf);
	});
</script>

<div class="rounded-lg border border-gray-200 bg-white p-3">
	<!-- 映像は消音で流し、音は音声トラックの <audio> で流す（動画の音も音声トラックの区間として扱うため） -->
	<div class="mb-2 overflow-hidden rounded bg-black {hasVideo ? '' : 'hidden'}">
		<video
			bind:this={video}
			muted
			playsinline
			class="max-h-80 w-full"
			style="opacity: {shownVideo ? videoFade : 0}; transform: {orient}"
		></video>
	</div>
	<audio bind:this={audio1} class="hidden"></audio>
	<audio bind:this={audio2} class="hidden"></audio>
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
		{#if pending}
			<span class="text-xs text-gray-500">処理後の音を作成中の素材は、元の音で再生します</span>
		{/if}
	</div>
</div>
