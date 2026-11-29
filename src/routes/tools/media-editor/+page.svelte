<script lang="ts">
	import { tools } from '$lib/data/tools';
	import Icon from '@iconify/svelte';
	import { onDestroy, onMount } from 'svelte';
	import { formatSize } from '../_shared/format-size';
	import { isVideoFile, videoFileAccept } from '../_shared/video-file';
	import { audioFileAccept, isAudioFile } from '../_shared/audio-file';
	import { parseTime } from '../_shared/ffmpeg-log';
	import modelUrl from './rnnoise-sh.rnnn?url';
	import { FfmpegRunner, type RunContext } from './ffmpeg-runner';
	import {
		AUDIO_OUTPUT,
		buildEditArgs,
		buildPreviewArgs,
		canCopyVideo,
		defaultFormat,
		outputName,
		DEFAULT_AUDIO,
		DEFAULT_VIDEO,
		FADES,
		parseProbe,
		parseSilences,
		RNNOISE_MODEL,
		silenceArgs,
		soundRanges,
		usesRnnoise,
		VIDEO_OUTPUT,
		type AudioFormat,
		type AudioSetting,
		type Segment,
		type VideoFormat,
		type VideoSetting
	} from './media-edit';
	import {
		closeGap,
		duplicateClips,
		MIN_CLIP_LENGTH,
		moveClips,
		placeMaterial,
		removeSelection,
		setFade,
		splitAt,
		totalLength,
		trimClip,
		withGroups,
		type Clip,
		type Gap,
		type TrackId
	} from './sequence';
	import { computeLevels, waveformArgs, waveformChannels } from './waveform';
	import { needsProcessing, sameAudio, type Material } from './types';
	import MaterialCard from './MaterialCard.svelte';
	import SequencePlayer from './SequencePlayer.svelte';
	import Timeline from './Timeline.svelte';

	const tool = tools.find((t) => t.name === 'media-editor');
	const accept = [videoFileAccept, audioFileAccept].join(',');
	const TOTAL_SIZE_WARNING = 2 * 1024 * 1024 * 1024; // 2GB

	type Result = {
		blob: Blob;
		url: string;
		name: string;
		isVideo: boolean;
		reencodedVideo: boolean;
	};

	const lifecycle = new AbortController();
	/** 素材の情報・音量のグラフ・試聴用の音声を作る。書き出しとは別のインスタンスで、編集を止めない */
	const background = new FfmpegRunner(lifecycle.signal);
	const exporter = new FfmpegRunner(lifecycle.signal);

	let isLoading = $state(true);
	let loadError = $state('');
	let materials = $state<Material[]>([]);
	let clips = $state<Clip[]>([]);
	let playhead = $state(0);
	/** 選択中の区間の id（複数選べる） */
	let selected = $state<number[]>([]);
	/** 選択中の間（Delete で詰める） */
	let selectedGap = $state<Gap | null>(null);
	/** 元に戻す・やり直しの履歴（シーケンスの区間の並び） */
	let undoStack = $state<Clip[][]>([]);
	let redoStack = $state<Clip[][]>([]);
	/** 同じ操作（1回のトリムのドラッグ）の間は履歴を1つにまとめる */
	let lastEditKey: string | null = null;
	const HISTORY_LIMIT = 100;
	let nextId = 0;
	let audioFormat = $state<AudioFormat>('mp3');
	let videoFormat = $state<VideoFormat>('mp4');
	/** 結合した後の全体の音量を揃える */
	let normalize = $state(false);
	let isExporting = $state(false);
	let cancelled = false;
	let progress = $state(0);
	let result = $state<Result | null>(null);
	let errorMessage = $state('');
	let message = $state('');
	let dragOver = $state(false);
	let model: Uint8Array | null = null;
	/** 設定を変えてから処理後の音を作り始めるまでの待ち時間 */
	const PREVIEW_DELAY_MS = 800;
	/** 素材ごとの待ちのタイマー（画面には出さないのでリアクティブにしない） */
	const previewTimers: Record<number, ReturnType<typeof setTimeout>> = {};
	let player = $state<{ toggle(): void } | undefined>();
	let playing = $state(false);

	const materialMap = $derived(new Map(materials.map((m) => [m.id, m])));
	const selectedClips = $derived(clips.filter((c) => selected.includes(c.id)));
	/** 1つだけ選んでいるときの区間（フェードはこのときだけ設定できる） */
	const single = $derived(selectedClips.length === 1 ? selectedClips[0] : null);
	/** 無音を検出中の素材があるか（終わるとシーケンスが変わるため、その間は書き出さない） */
	const detecting = $derived(materials.some((m) => m.detecting));
	const total = $derived(totalLength(clips));
	/** 映像トラックに区間があれば動画として、なければ音声として書き出す */
	const hasVideo = $derived(clips.some((c) => c.track === 'video'));
	/** 再生位置で分けられる区間があるか（選んでいればその区間、なければすべて） */
	const canSplit = $derived.by(() => {
		const targets = selected.length ? new Set(withGroups(clips, selected)) : null;
		return clips.some((c) => {
			if (targets && !targets.has(c.id)) return false;
			const at = c.start + (playhead - c.at);
			return at - c.start >= MIN_CLIP_LENGTH && c.end - at >= MIN_CLIP_LENGTH;
		});
	});

	onMount(() => {
		background
			.preload()
			.catch((err) => {
				if (lifecycle.signal.aborted) return;
				loadError =
					'FFmpegの読み込みに失敗しました。ページを再読み込みしてください。' +
					(err instanceof Error ? ` (${err.message})` : '');
			})
			.finally(() => {
				if (!lifecycle.signal.aborted) isLoading = false;
			});
	});

	onDestroy(() => {
		lifecycle.abort();
		background.dispose();
		exporter.dispose();
		for (const m of materials) revokeMaterial(m);
		if (result) URL.revokeObjectURL(result.url);
	});

	function revokeMaterial(m: Material) {
		clearTimeout(previewTimers[m.id]);
		delete previewTimers[m.id];
		URL.revokeObjectURL(m.url);
		if (m.preview) URL.revokeObjectURL(m.preview.url);
	}

	/** 削除された素材の処理結果は捨てるため、毎回いまの一覧から探す */
	function live(id: number): Material | undefined {
		return materials.find((m) => m.id === id);
	}

	function isMediaFile(file: File): boolean {
		return isVideoFile(file) || isAudioFile(file);
	}

	/**
	 * FFmpeg の writeFile はデータのバッファを Worker へ転送し、元のバッファは使えなくなる。
	 * そのため取得したモデルはここで持ち続け、書き込むたびに複製を渡す
	 */
	async function loadModel(): Promise<Uint8Array> {
		if (model) return model.slice();
		const res = await fetch(modelUrl, { signal: lifecycle.signal });
		if (!res.ok) throw new Error(`ノイズ軽減のモデルを読み込めませんでした（${res.status}）`);
		model = new Uint8Array(await res.arrayBuffer());
		return model.slice();
	}

	/** RNNoise を使うときだけ、モデルを FFmpeg に書き込む */
	async function prepareNoise(ctx: RunContext, audios: AudioSetting[]) {
		if (audios.some(usesRnnoise)) await ctx.writeFile(RNNOISE_MODEL, await loadModel());
	}

	function addFiles(list: FileList | File[]) {
		const files = Array.from(list);
		const picked = files.filter(isMediaFile);
		if (!picked.length) {
			message = '音声または動画のファイルを選択してください';
			return;
		}
		const size = [...materials.map((m) => m.file), ...picked].reduce((s, f) => s + f.size, 0);
		if (
			size >= TOTAL_SIZE_WARNING &&
			!confirm(
				`素材の合計が大きいため（${formatSize(size)}）、書き出し時にメモリ不足になる場合があります。追加しますか？`
			)
		)
			return;
		const skipped = files.length - picked.length;
		message = skipped ? `${skipped}件は対象外にしました（音声・動画以外のファイル）` : '';
		const added = picked.map(
			(file): Material => ({
				id: nextId++,
				file,
				url: URL.createObjectURL(file),
				probe: null,
				error: '',
				levels: null,
				audio: { ...DEFAULT_AUDIO },
				video: { ...DEFAULT_VIDEO },
				detecting: false,
				preview: null,
				previewing: false,
				previewError: ''
			})
		);
		materials = [...materials, ...added];
		// 書き出し用の FFmpeg も先に読み込み、初回の書き出しで待たないようにする
		void exporter.preload().catch(() => {});
		// 先に全素材の情報を読み（読めたものからシーケンスの末尾に並べる）、その後で音量のグラフを作る
		for (const m of added) void probeMaterial(m.id);
		for (const m of added) void makeWaveform(m.id);
	}

	async function probeMaterial(id: number) {
		const log: string[] = [];
		try {
			const probe = await background.run(async (ctx) => {
				const m = live(id);
				if (!m) return null;
				// 出力を指定せずに実行すると、FFmpeg は入力の情報をログに出して終了する
				await ctx.exec(['-hide_banner', '-i', await ctx.mount(id, m.file)], (line) =>
					log.push(line)
				);
				return parseProbe(log);
			});
			const m = live(id);
			if (!m || !probe) return;
			if (probe.duration === null || probe.duration <= 0) m.error = '長さを読み取れませんでした';
			else if (probe.videoCodec === null && !probe.hasAudio)
				m.error = '映像も音声も含まれていません';
			m.probe = probe;
			if (m.error || probe.duration === null) return;
			// 最初の動画・音声の拡張子に合わせて、出力形式の初期値を選ぶ
			if (probe.videoCodec !== null && !materials.some((x) => x !== m && x.probe?.videoCodec))
				videoFormat = defaultFormat('video', m.file.name);
			if (
				probe.videoCodec === null &&
				!materials.some((x) => x !== m && x.probe && !x.probe.videoCodec)
			)
				audioFormat = defaultFormat('audio', m.file.name);
			addToSequence(id);
		} catch (err) {
			const m = live(id);
			if (m && !lifecycle.signal.aborted)
				m.error = '読み込めませんでした' + (err instanceof Error ? `（${err.message}）` : '');
		}
	}

	async function makeWaveform(id: number) {
		try {
			const levels = await background.run(async (ctx) => {
				const m = live(id);
				if (!m?.probe?.hasAudio || m.error) return null;
				const out = `wave${id}.pcm`;
				try {
					const channels = waveformChannels(m.probe.audioChannels);
					const args = waveformArgs(await ctx.mount(id, m.file), out, channels);
					if ((await ctx.exec(args)) !== 0) throw new Error('音量のグラフを作れませんでした');
					return computeLevels(await ctx.readFile(out), channels);
				} finally {
					await ctx.deleteFile(out);
				}
			});
			const m = live(id);
			if (m && levels) m.levels = levels;
		} catch {
			// グラフは補助的な表示なので、作れなくても編集・書き出しは続けられる
		}
	}

	async function makePreview(id: number) {
		const m = live(id);
		if (!m || m.previewing) return;
		const audio: AudioSetting = { ...m.audio };
		m.previewing = true;
		m.previewError = '';
		try {
			const made = await background.run(async (ctx) => {
				const current = live(id);
				if (!current) return null;
				const out = `preview${id}.mp3`;
				const pcm = `preview${id}.pcm`;
				try {
					await prepareNoise(ctx, [audio]);
					const args = buildPreviewArgs(await ctx.mount(id, current.file), audio, out);
					if ((await ctx.exec(args)) !== 0) throw new Error('試聴用の音声を作れませんでした');
					const blob = new Blob([new Uint8Array(await ctx.readFile(out))], {
						type: 'audio/mpeg'
					});
					// 軽減後の音の音量のグラフ（MP3 は2チャンネルまでなので、元がモノラルでなければ2で読む）
					const channels = current.probe?.audioChannels === 1 ? 1 : 2;
					let levels: Float32Array | null = null;
					if ((await ctx.exec(waveformArgs(out, pcm, channels))) === 0)
						levels = computeLevels(await ctx.readFile(pcm), channels);
					return { blob, levels };
				} finally {
					await ctx.deleteFile(out);
					await ctx.deleteFile(pcm);
					await ctx.deleteFile(RNNOISE_MODEL);
				}
			});
			const current = live(id);
			if (!current || !made) return;
			if (current.preview) URL.revokeObjectURL(current.preview.url);
			current.preview = {
				url: URL.createObjectURL(made.blob),
				audio,
				levels: made.levels
			};
		} catch (err) {
			const current = live(id);
			if (current && !lifecycle.signal.aborted)
				current.previewError = err instanceof Error ? err.message : String(err);
		} finally {
			const current = live(id);
			if (current) {
				current.previewing = false;
				// 作っている間に設定が変わっていたら、いまの設定で作り直す
				// （作った設定が失敗していても、いまの設定は別なので作る。同じ設定では繰り返さない）
				if (needsProcessing(current.audio) && !sameAudio(current.audio, audio)) {
					current.previewError = '';
					void makePreview(id);
				}
			}
		}
	}

	function setAudio(id: number, change: Partial<AudioSetting>, immediate = false) {
		const m = live(id);
		if (!m) return;
		const before = m.audio;
		m.audio = { ...m.audio, ...change };
		revokeResult();
		// 倍率は再生しながらかけるので、倍率だけの変更では処理後の音を作り直さない
		if (sameAudio(before, m.audio)) return;
		// 試聴とプレビューに使う、処理後の音をバックグラウンドで作る。詳細の選択肢を続けて試すときに
		// 途中の設定まで処理しないよう、最後の変更から少し待ってから始める（段階を選んだときはすぐ始める）
		clearTimeout(previewTimers[id]);
		if (immediate) {
			delete previewTimers[id];
			if (needsProcessing(m.audio)) void makePreview(id);
			return;
		}
		previewTimers[id] = setTimeout(() => {
			delete previewTimers[id];
			const current = live(id);
			if (current && needsProcessing(current.audio)) void makePreview(id);
		}, PREVIEW_DELAY_MS);
	}

	function setVideo(id: number, change: Partial<VideoSetting>) {
		const m = live(id);
		if (!m) return;
		m.video = { ...m.video, ...change };
		revokeResult();
	}

	/** 無音を除いた区間に分けて、シーケンスの末尾に追加する */
	async function addSound(id: number) {
		const m = live(id);
		const duration = m?.probe?.duration;
		if (!m || m.error || !duration || m.detecting || isExporting) return;
		m.detecting = true;
		const log: string[] = [];
		try {
			const code = await background.run(async (ctx) => {
				const current = live(id);
				if (!current) return null;
				return ctx.exec(silenceArgs(await ctx.mount(id, current.file)), (line) => log.push(line));
			});
			if (code === null || !live(id) || isExporting) return;
			if (code !== 0) throw new Error('無音を検出できませんでした');
			const ranges = soundRanges(parseSilences(log, duration), duration);
			if (!ranges.length) {
				message = `${m.file.name} には、無音でない部分が見つかりませんでした`;
				return;
			}
			editClips(placeMaterial(clips, id, ranges, kindsOf(m), () => nextId++));
			message = `${m.file.name} を無音で分けて、${ranges.length}個の区間を追加しました`;
		} catch (err) {
			if (!lifecycle.signal.aborted) message = err instanceof Error ? err.message : String(err);
		} finally {
			const current = live(id);
			if (current) current.detecting = false;
		}
	}

	function removeMaterial(id: number) {
		const m = live(id);
		if (!m || isExporting) return;
		revokeMaterial(m);
		void background.release(id).catch(() => {});
		void exporter.release(id).catch(() => {});
		materials = materials.filter((x) => x.id !== id);
		// 削除した素材の区間は、元に戻しても戻さない。素材の削除自体は履歴に積まない
		const next = clips.filter((c) => c.materialId !== id);
		undoStack = withoutMaterial(undoStack, id, next);
		redoStack = withoutMaterial(redoStack, id, next);
		restore(next);
		playhead = Math.min(playhead, totalLength(clips));
		revokeResult();
	}

	/** 素材の中身（映像・音声があるか）。区間をどのトラックに置くかを決める */
	function kindsOf(m: Material): { video: boolean; audio: boolean } {
		return { video: m.probe?.videoCodec != null, audio: m.probe?.hasAudio ?? false };
	}

	/** 素材全体を置く。at・track を指定しなければ末尾に置く（動画は映像と音声1、音声は音声1） */
	function addToSequence(id: number, at?: number, track?: TrackId) {
		const m = live(id);
		const duration = m?.probe?.duration;
		if (!m || m.error || !duration || isExporting) return;
		editClips(
			placeMaterial(
				clips,
				id,
				[{ start: 0, end: duration }],
				{ ...kindsOf(m), at, track },
				() => nextId++
			)
		);
	}

	/** シーケンスを変え、元に戻せるよう履歴に積む。key が直前と同じなら1つの操作としてまとめる */
	function editClips(next: Clip[], key: string | null = null) {
		if (next === clips) return;
		if (key === null || key !== lastEditKey) {
			undoStack = [...undoStack.slice(-(HISTORY_LIMIT - 1)), clips];
			redoStack = [];
		}
		lastEditKey = key;
		clips = next;
		selected = selected.filter((id) => next.some((c) => c.id === id));
		selectedGap = null;
		playhead = Math.min(playhead, totalLength(next));
		revokeResult();
	}

	/** 履歴から素材の区間を除き、続けて同じ並びになった段（と今の並びと同じ最後の段）を畳む */
	function withoutMaterial(stack: Clip[][], id: number, current: Clip[]): Clip[][] {
		const key = (list: Clip[]) => JSON.stringify(list);
		const result: Clip[][] = [];
		for (const list of stack.map((l) => l.filter((c) => c.materialId !== id)))
			if (!result.length || key(result.at(-1)!) !== key(list)) result.push(list);
		if (result.length && key(result.at(-1)!) === key(current)) result.pop();
		return result;
	}

	function restore(list: Clip[]) {
		clips = list;
		lastEditKey = null;
		selectedGap = null;
		selected = selected.filter((id) => list.some((c) => c.id === id));
		playhead = Math.min(playhead, totalLength(list));
		revokeResult();
	}

	function undo() {
		const previous = undoStack.at(-1);
		if (!previous || isExporting) return;
		undoStack = undoStack.slice(0, -1);
		redoStack = [...redoStack, clips];
		restore(previous);
	}

	function redo() {
		const next = redoStack.at(-1);
		if (!next || isExporting) return;
		redoStack = redoStack.slice(0, -1);
		undoStack = [...undoStack, clips];
		restore(next);
	}

	/** 再生位置で分ける。区間を選んでいればその区間（と結んだ区間）だけ、なければすべてのトラック */
	function split() {
		editClips(splitAt(clips, playhead, selected.length ? selected : null, () => nextId++));
	}

	/** 選択中の区間を消す（映像を消すと結んだ音も消え、音だけを選べば音だけ消える）。間を選んでいれば詰める */
	function removeSelected() {
		if (selectedGap) {
			const next = closeGap(clips, selectedGap);
			if (next) editClips(next);
			else message = 'ほかのトラックの区間と重なるため、この間は詰められません';
			return;
		}
		if (!selected.length) return;
		editClips(removeSelection(clips, selected));
		selected = [];
	}

	function move(ids: number[], delta: number, toTrack: TrackId | null) {
		const next = moveClips(clips, ids, delta, toTrack);
		if (next) editClips(next);
		else message = 'ほかの区間と重なるため、その位置には動かせません';
	}

	function duplicateSelected() {
		if (!selected.length) return;
		editClips(duplicateClips(clips, selected, () => nextId++));
	}

	function trim(id: number, edge: 'start' | 'end', value: number, key: string) {
		const clip = clips.find((c) => c.id === id);
		const duration = clip && materialMap.get(clip.materialId)?.probe?.duration;
		if (duration) editClips(trimClip(clips, id, edge, value, duration), key);
	}

	function clearAll() {
		if (isExporting) return;
		for (const m of materials) {
			revokeMaterial(m);
			void background.release(m.id).catch(() => {});
			void exporter.release(m.id).catch(() => {});
		}
		materials = [];
		clips = [];
		undoStack = [];
		redoStack = [];
		playhead = 0;
		selected = [];
		selectedGap = null;
		message = '';
		errorMessage = '';
		revokeResult();
	}

	function revokeResult() {
		if (result) URL.revokeObjectURL(result.url);
		result = null;
	}

	async function exportSequence() {
		if (!clips.length || isExporting) return;
		// File は $state.snapshot で複製できないため、必要な値だけを取り出す
		const parts = clips.flatMap((clip) => {
			const m = materialMap.get(clip.materialId);
			return m?.probe
				? [
						{
							clip: { ...clip },
							file: m.file,
							probe: m.probe,
							audio: { ...m.audio },
							video: { ...m.video }
						}
					]
				: [];
		});
		const asVideo = parts.some((p) => p.clip.track === 'video');
		const format = asVideo ? videoFormat : audioFormat;
		const plan = asVideo
			? { kind: 'video' as const, format: videoFormat, normalize }
			: { kind: 'audio' as const, format: audioFormat, normalize };
		// 書き出す名前は、最初に始まる区間の素材から
		const firstName = [...parts].sort((a, b) => a.clip.at - b.clip.at)[0]?.file.name ?? 'media';
		isExporting = true;
		progress = 0;
		errorMessage = '';
		revokeResult();
		const recent: string[] = [];
		try {
			const done = await exporter.run(async (ctx) => {
				const video: Segment[] = [];
				const audio: Segment[] = [];
				for (const p of parts)
					(p.clip.track === 'video' ? video : audio).push({
						input: await ctx.mount(p.clip.materialId, p.file),
						at: p.clip.at,
						start: p.clip.start,
						end: p.clip.end,
						probe: p.probe,
						audio: p.audio,
						video: p.video,
						fadeIn: p.clip.fadeIn,
						fadeOut: p.clip.fadeOut
					});
				const output = `output.${format}`;
				const args = buildEditArgs(video, audio, plan, output);
				await prepareNoise(
					ctx,
					parts.filter((p) => p.clip.track !== 'video').map((p) => p.audio)
				);
				const length = totalLength(parts.map((p) => p.clip));
				try {
					const code = await ctx.exec(args, (line) => {
						recent.splice(0, recent.length, ...recent.slice(-4), line);
						const time = parseTime(line);
						if (time !== null && length > 0)
							progress = Math.min(99, Math.round((time / length) * 100));
					});
					if (code !== 0)
						throw new Error(
							'書き出しに失敗しました。ファイルの破損や非対応の形式、メモリ不足、または選んだ出力形式に入れられない内容の可能性があります。' +
								(recent.length ? `\nFFmpegのログ: ${recent.join(' / ')}` : '')
						);
					const data = await ctx.readFile(output);
					if (!data.length) throw new Error('FFmpegから空の出力が返されました');
					return {
						data,
						reencodedVideo: asVideo && !canCopyVideo(video, audio, videoFormat)
					};
				} finally {
					await ctx.deleteFile(output);
					await ctx.deleteFile(RNNOISE_MODEL);
				}
			});
			const mime = asVideo ? VIDEO_OUTPUT[videoFormat].mime : AUDIO_OUTPUT[audioFormat].mime;
			const blob = new Blob([new Uint8Array(done.data)], { type: mime });
			result = {
				blob,
				url: URL.createObjectURL(blob),
				name: outputName(firstName, format),
				isVideo: asVideo,
				reencodedVideo: done.reencodedVideo
			};
			progress = 100;
			download();
		} catch (err) {
			if (lifecycle.signal.aborted) return;
			errorMessage = cancelled
				? '書き出しを中止しました'
				: err instanceof Error
					? err.message
					: String(err);
		} finally {
			cancelled = false;
			isExporting = false;
		}
	}

	function cancelExport() {
		if (!isExporting) return;
		cancelled = true;
		exporter.cancel();
	}

	function download() {
		if (!result) return;
		const a = document.createElement('a');
		a.href = result.url;
		a.download = result.name;
		a.click();
	}

	function onFileInput(e: Event) {
		const input = e.target as HTMLInputElement;
		if (input.files?.length) addFiles(input.files);
		input.value = '';
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		dragOver = false;
		if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
	}

	function onKeydown(e: KeyboardEvent) {
		// 入力欄での入力は妨げない
		const target = e.target as HTMLElement;
		if (
			['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) ||
			isExporting ||
			!materials.length
		)
			return;
		const mod = e.ctrlKey || e.metaKey;
		const key = e.key.toLowerCase();
		if (mod && key === 'z') {
			e.preventDefault();
			if (e.shiftKey) redo();
			else undo();
		} else if (mod && key === 'y') {
			e.preventDefault();
			redo();
		} else if (mod && key === 'd') {
			e.preventDefault();
			duplicateSelected();
		} else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && selected.length) {
			// 選んだ区間を少し動かす（Shift で 1 秒）
			e.preventDefault();
			move(selected, (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowLeft' ? -1 : 1), null);
		} else if (mod || e.altKey) {
			return;
		} else if (key === 's' && canSplit) {
			e.preventDefault();
			split();
		} else if (e.key === ' ' && target.tagName !== 'BUTTON' && clips.length) {
			// ボタンにフォーカスがあるときは、ボタンを押す動作に任せる。長押しでは切り替え続けない
			e.preventDefault();
			if (!e.repeat) player?.toggle();
		} else if ((e.key === 'Delete' || e.key === 'Backspace') && (selected.length || selectedGap)) {
			e.preventDefault();
			removeSelected();
		} else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			e.preventDefault();
			const step = (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowLeft' ? -1 : 1);
			playhead = Math.max(0, Math.min(total, Math.round((playhead + step) * 10) / 10));
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="mx-auto max-w-6xl">
	<div class="mb-6 flex items-center">
		{#if tool?.icon}<Icon icon={tool.icon} class="mr-4 h-10 w-10" />{/if}
		<h1 class="text-3xl font-bold">{tool?.nameJa}</h1>
	</div>

	<div
		role="button"
		tabindex="0"
		aria-label="ファイルをドラッグ&ドロップまたはクリックして選択"
		ondragover={(e) => {
			e.preventDefault();
			dragOver = true;
		}}
		ondragleave={() => (dragOver = false)}
		ondrop={onDrop}
		onclick={() => document.getElementById('media-editor-input')?.click()}
		onkeydown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				document.getElementById('media-editor-input')?.click();
			}
		}}
		class="mb-4 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed text-center transition-colors {materials.length
			? 'p-3'
			: 'p-8'} {dragOver ? 'border-blue-400 bg-blue-50' : 'border-gray-300 bg-gray-50'}"
	>
		<Icon icon="mdi:file-upload" class="mb-1 h-8 w-8 text-gray-400" />
		<p class="text-gray-700">
			{materials.length
				? '素材を追加'
				: '音声・動画ファイルをドラッグ＆ドロップ、またはクリックして選択'}
		</p>
		<p class="text-xs text-gray-500">
			音声と動画は混ぜられません。処理はすべてブラウザ内で行います
		</p>
		<input
			id="media-editor-input"
			type="file"
			{accept}
			multiple
			onchange={onFileInput}
			class="hidden"
		/>
	</div>

	{#if message}
		<p role="status" class="mb-4 text-sm text-amber-700">{message}</p>
	{/if}
	{#if isLoading}
		<p class="mb-4 flex items-center gap-2 text-sm text-gray-600">
			<span class="h-4 w-4 animate-spin rounded-full border-b-2 border-blue-600"></span>
			FFmpegを読み込み中...（初回は時間がかかります）
		</p>
	{/if}
	{#if loadError}
		<p role="alert" class="mb-4 text-sm text-red-600">{loadError}</p>
	{/if}

	{#if materials.length}
		<div class="mb-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
			<section>
				<h2 class="mb-2 font-medium text-gray-900">素材</h2>
				<div role="list" class="space-y-2">
					{#each materials as material (material.id)}
						<MaterialCard
							{material}
							disabled={isExporting}
							onAudio={(change, immediate) => setAudio(material.id, change, immediate)}
							onVideo={(change) => setVideo(material.id, change)}
							onAddSound={() => addSound(material.id)}
							onPreview={() => makePreview(material.id)}
							onAdd={() => addToSequence(material.id)}
							onRemove={() => removeMaterial(material.id)}
						/>
					{/each}
				</div>
			</section>
			<section>
				<h2 class="mb-2 font-medium text-gray-900">プレビュー</h2>
				<SequencePlayer
					bind:this={player}
					{clips}
					materials={materialMap}
					bind:playhead
					bind:playing
				/>
			</section>
		</div>

		<section class="mb-4">
			<div class="mb-2 flex flex-wrap items-center gap-2">
				<h2 class="font-medium text-gray-900">シーケンス</h2>
				<button
					onclick={() => player?.toggle()}
					disabled={!clips.length}
					aria-label={playing ? '一時停止' : '再生'}
					class="mr-auto rounded-full bg-blue-600 p-1.5 text-white hover:bg-blue-700 disabled:opacity-40"
				>
					<Icon icon={playing ? 'mdi:pause' : 'mdi:play'} class="h-4 w-4" />
				</button>
				<button
					onclick={undo}
					disabled={isExporting || !undoStack.length}
					aria-label="元に戻す"
					title="元に戻す（Ctrl+Z）"
					class="rounded border border-gray-300 bg-white p-1 hover:bg-gray-50 disabled:opacity-40"
				>
					<Icon icon="mdi:undo" class="h-5 w-5" />
				</button>
				<button
					onclick={redo}
					disabled={isExporting || !redoStack.length}
					aria-label="やり直し"
					title="やり直し（Ctrl+Shift+Z）"
					class="rounded border border-gray-300 bg-white p-1 hover:bg-gray-50 disabled:opacity-40"
				>
					<Icon icon="mdi:redo" class="h-5 w-5" />
				</button>
				<button
					onclick={split}
					disabled={isExporting || !canSplit}
					class="rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-50 disabled:opacity-40"
				>
					<Icon icon="mdi:content-cut" class="mr-1 inline h-4 w-4" />再生位置で分割（S）
				</button>
			</div>
			<!-- 選択中の区間の操作。選んでいなくても同じ大きさで出し、配置が動かないようにする -->
			<div
				class="mb-2 flex flex-wrap items-center gap-3 rounded border px-3 py-1.5 text-sm {selectedClips.length ||
				selectedGap
					? 'border-blue-200 bg-blue-50'
					: 'border-gray-200 bg-gray-50'}"
			>
				<!-- 文言の長さで改行や幅が変わらないよう、短い表記・折り返しなし・固定幅にする -->
				<span
					class="w-24 shrink-0 whitespace-nowrap {selectedClips.length || selectedGap
						? 'text-blue-900'
						: 'text-gray-500'}"
					title={selectedGap
						? '削除で、この間の後ろをすべてのトラックで前へ詰めます'
						: selectedClips.length
							? ''
							: '区間をクリックすると編集できます（Shift+クリックで複数）。何もないところをクリックすると間を選べます'}
				>
					{selectedGap
						? '間を選択'
						: selectedClips.length
							? `${selectedClips.length}区間を選択`
							: '未選択'}
				</span>
				{#each [['fadeIn', 'フェードイン'], ['fadeOut', 'フェードアウト']] as const as [edge, label] (edge)}
					<label
						class="flex items-center gap-1 {single ? '' : 'text-gray-400'}"
						title={single ? '' : '区間を1つだけ選ぶと設定できます'}
					>
						{label}
						<select
							value={String(single ? single[edge] : 0)}
							onchange={(e) => {
								if (single)
									editClips(
										setFade(
											clips,
											single.id,
											edge,
											Number((e.currentTarget as HTMLSelectElement).value)
										)
									);
							}}
							disabled={isExporting || !single}
							class="rounded border border-gray-300 bg-white px-1 py-0.5 disabled:opacity-50"
						>
							{#each FADES as fade (fade)}
								<option value={String(fade)}>{fade === 0 ? 'なし' : `${fade}秒`}</option>
							{/each}
						</select>
					</label>
				{/each}
				<button
					onclick={duplicateSelected}
					disabled={isExporting || !selectedClips.length}
					title="複製（Ctrl+D）"
					class="rounded border border-gray-300 bg-white px-2 py-0.5 hover:bg-gray-50 disabled:opacity-40"
				>
					<Icon icon="mdi:content-copy" class="mr-1 inline h-4 w-4" />複製
				</button>
				<button
					onclick={() => removeSelected()}
					disabled={isExporting || (!selectedClips.length && !selectedGap)}
					title={selectedGap ? '間を詰める（Delete）' : '削除（Delete）'}
					class="rounded border border-gray-300 bg-white px-2 py-0.5 text-red-700 hover:bg-red-50 disabled:opacity-40"
				>
					<Icon icon="mdi:delete" class="mr-1 inline h-4 w-4" />削除
				</button>
			</div>
			<Timeline
				{clips}
				materials={materialMap}
				bind:playhead
				bind:selected
				bind:selectedGap
				following={playing}
				disabled={isExporting}
				onMove={move}
				onTrim={trim}
				onDropMaterial={(id, at, track) => addToSequence(id, at, track)}
			/>
		</section>

		<section
			class="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4"
		>
			<div class="text-sm">
				<label for="media-editor-format" class="mb-1 block font-medium">出力形式</label>
				{#if hasVideo}
					<select
						id="media-editor-format"
						bind:value={videoFormat}
						disabled={isExporting}
						class="rounded border border-gray-300 px-2 py-1"
					>
						{#each Object.entries(VIDEO_OUTPUT) as [key, out] (key)}
							<option value={key}>{out.label}</option>
						{/each}
					</select>
				{:else}
					<select
						id="media-editor-format"
						bind:value={audioFormat}
						disabled={isExporting}
						class="rounded border border-gray-300 px-2 py-1"
					>
						{#each Object.entries(AUDIO_OUTPUT) as [key, out] (key)}
							<option value={key}>{out.label}</option>
						{/each}
					</select>
				{/if}
			</div>
			<label
				class="flex items-center gap-1 text-sm"
				title="結合した後の全体の音量を一定の大きさ（-16 LUFS）に揃えます。プレビューには反映されず、書き出し時にかかります"
			>
				<input type="checkbox" bind:checked={normalize} disabled={isExporting} />
				全体の音量を揃える
			</label>
			{#if hasVideo}
				<p class="max-w-md min-w-56 flex-1 text-xs text-gray-600">
					区間が1つで素材の先頭から始まり、元の映像をそのまま入れられる形式なら映像は再エンコードしません。それ以外は再エンコードするため、動画の長さの数倍の時間がかかることがあります。大きさとフレームレートは最初の区間に揃えます。
				</p>
			{/if}
			<div class="ml-auto flex gap-2">
				{#if isExporting}
					<button
						onclick={cancelExport}
						class="rounded bg-red-600 px-4 py-2 text-white hover:bg-red-700">中止</button
					>
				{/if}
				<button
					onclick={exportSequence}
					disabled={isExporting || detecting || !clips.length || total <= 0}
					title={detecting ? '無音の検出が終わるまで待ってください' : ''}
					class="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
				>
					{#if isExporting}
						書き出し中... {progress}%
					{:else}
						<Icon icon="mdi:export" class="mr-1 inline h-5 w-5" />書き出す
					{/if}
				</button>
				<button
					onclick={clearAll}
					disabled={isExporting}
					class="rounded bg-gray-500 px-4 py-2 text-white hover:bg-gray-600 disabled:opacity-50"
					>クリア</button
				>
			</div>
			{#if isExporting}
				<div class="h-2 w-full rounded-full bg-gray-200">
					<div
						class="h-2 rounded-full bg-blue-600 transition-all duration-300"
						style="width: {progress}%"
					></div>
				</div>
			{/if}
		</section>

		{#if errorMessage}
			<p role="alert" class="mb-4 text-sm whitespace-pre-line text-red-600">{errorMessage}</p>
		{/if}

		{#if result}
			<div class="rounded-lg border border-gray-200 bg-white p-4">
				<div class="mb-2 flex items-center justify-between">
					<h2 class="font-medium text-gray-900">書き出し結果</h2>
					<button
						onclick={download}
						class="rounded bg-green-600 px-3 py-1 text-sm text-white hover:bg-green-700"
					>
						<Icon icon="mdi:download" class="mr-1 inline h-4 w-4" />ダウンロード
					</button>
				</div>
				<p class="mb-2 text-sm text-gray-600">
					{result.name}（{formatSize(
						result.blob.size
					)}）{#if result.isVideo}・映像は{result.reencodedVideo
							? '再エンコードしました'
							: '元のまま'}{/if}
				</p>
				{#if result.isVideo}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video src={result.url} controls class="max-h-96 w-full rounded bg-black"></video>
				{:else}
					<audio src={result.url} controls class="w-full"></audio>
				{/if}
				<p class="mt-1 text-xs text-gray-500">
					形式によってはブラウザで再生できませんが、ダウンロードしたファイルは再生できます
				</p>
			</div>
		{/if}
	{/if}
</div>
