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
		parseProbe,
		RNNOISE_MODEL,
		usesRnnoise,
		VIDEO_OUTPUT,
		type AudioFormat,
		type MediaKind,
		type NoiseSetting,
		type Segment,
		type VideoFormat
	} from './media-edit';
	import {
		insertMaterial,
		locate,
		MIN_CLIP_LENGTH,
		moveClip,
		removeClip,
		splitAt,
		totalLength,
		trimClip,
		type Clip
	} from './sequence';
	import { computeLevels, waveformArgs, waveformChannels } from './waveform';
	import { needsProcessing, sameNoise, type Material } from './types';
	import MaterialCard from './MaterialCard.svelte';
	import SequencePlayer from './SequencePlayer.svelte';
	import Timeline from './Timeline.svelte';

	const tool = tools.find((t) => t.name === 'media-editor');
	const accept = [videoFileAccept, audioFileAccept].join(',');
	const TOTAL_SIZE_WARNING = 2 * 1024 * 1024 * 1024; // 2GB

	type Result = { blob: Blob; url: string; name: string; reencodedVideo: boolean };

	const lifecycle = new AbortController();
	/** 素材の情報・音量のグラフ・試聴用の音声を作る。書き出しとは別のインスタンスで、編集を止めない */
	const background = new FfmpegRunner(lifecycle.signal);
	const exporter = new FfmpegRunner(lifecycle.signal);

	let isLoading = $state(true);
	let loadError = $state('');
	let kind = $state<MediaKind | null>(null);
	let materials = $state<Material[]>([]);
	let clips = $state<Clip[]>([]);
	let playhead = $state(0);
	let selected = $state<number | null>(null);
	let nextId = 0;
	let audioFormat = $state<AudioFormat>('mp3');
	let videoFormat = $state<VideoFormat>('mp4');
	let isExporting = $state(false);
	let cancelled = false;
	let progress = $state(0);
	let result = $state<Result | null>(null);
	let errorMessage = $state('');
	let message = $state('');
	let dragOver = $state(false);
	let model: Uint8Array | null = null;
	let player = $state<{ toggle(): void } | undefined>();
	let playing = $state(false);

	const materialMap = $derived(new Map(materials.map((m) => [m.id, m])));
	const selectedIndex = $derived(clips.findIndex((c) => c.id === selected));
	const total = $derived(totalLength(clips));
	const canSplit = $derived.by(() => {
		const found = locate(clips, playhead);
		if (!found) return false;
		const clip = clips[found.index];
		return (
			found.sourceTime - clip.start >= MIN_CLIP_LENGTH &&
			clip.end - found.sourceTime >= MIN_CLIP_LENGTH
		);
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
		URL.revokeObjectURL(m.url);
		if (m.preview) URL.revokeObjectURL(m.preview.url);
	}

	/** 削除された素材の処理結果は捨てるため、毎回いまの一覧から探す */
	function live(id: number): Material | undefined {
		return materials.find((m) => m.id === id);
	}

	function fileKind(file: File): MediaKind | null {
		if (isVideoFile(file)) return 'video';
		if (isAudioFile(file)) return 'audio';
		return null;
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
	async function prepareNoise(ctx: RunContext, noises: NoiseSetting[]) {
		if (noises.some((n) => usesRnnoise(n.method)))
			await ctx.writeFile(RNNOISE_MODEL, await loadModel());
	}

	function addFiles(list: FileList | File[]) {
		const files = Array.from(list);
		const target = kind ?? files.map(fileKind).find((k) => k !== null) ?? null;
		if (!target) {
			message = '音声または動画のファイルを選択してください';
			return;
		}
		const picked = files.filter((f) => fileKind(f) === target);
		const size = [...materials.map((m) => m.file), ...picked].reduce((s, f) => s + f.size, 0);
		if (
			size >= TOTAL_SIZE_WARNING &&
			!confirm(
				`素材の合計が大きいため（${formatSize(size)}）、書き出し時にメモリ不足になる場合があります。追加しますか？`
			)
		)
			return;
		const skipped = files.length - picked.length;
		message = skipped
			? `${skipped}件は対象外にしました（${target === 'video' ? '動画' : '音声'}以外のファイル。音声と動画は混ぜられません）`
			: '';
		if (!materials.length) {
			kind = target;
			if (target === 'video') videoFormat = defaultFormat('video', picked[0].name);
			else audioFormat = defaultFormat('audio', picked[0].name);
		}
		const added = picked.map(
			(file): Material => ({
				id: nextId++,
				file,
				url: URL.createObjectURL(file),
				probe: null,
				error: '',
				levels: null,
				noise: { method: 'none', strength: 'medium' },
				gain: 1,
				preview: null,
				previewing: false,
				previewError: ''
			})
		);
		materials = [...materials, ...added];
		// 書き出し用の FFmpeg も先に読み込み、初回の書き出しで待たないようにする
		void exporter.preload().catch(() => {});
		// 先に全素材の情報を読み（読めたものからシーケンスの末尾に並べる）、その後で音量のグラフを作る
		for (const m of added) void probeMaterial(m.id, target);
		for (const m of added) void makeWaveform(m.id);
	}

	async function probeMaterial(id: number, target: MediaKind) {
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
			else if (target === 'video' && probe.videoCodec === null) m.error = '映像が含まれていません';
			else if (target === 'audio' && !probe.hasAudio) m.error = '音声が含まれていません';
			m.probe = probe;
			if (!m.error && probe.duration !== null)
				clips = insertMaterial(clips, clips.length, id, probe.duration, nextId++);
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
		const noise = { ...m.noise };
		const gain = m.gain;
		m.previewing = true;
		m.previewError = '';
		try {
			const made = await background.run(async (ctx) => {
				const current = live(id);
				if (!current) return null;
				const out = `preview${id}.mp3`;
				const pcm = `preview${id}.pcm`;
				try {
					await prepareNoise(ctx, [noise]);
					const args = buildPreviewArgs(await ctx.mount(id, current.file), noise, gain, out);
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
				noise,
				gain,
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
				if (
					needsProcessing(current) &&
					(!sameNoise(current.noise, noise) || current.gain !== gain)
				) {
					current.previewError = '';
					void makePreview(id);
				}
			}
		}
	}

	function setAudio(id: number, change: { noise?: NoiseSetting; gain?: number }) {
		const m = live(id);
		if (!m) return;
		if (change.noise) m.noise = change.noise;
		if (change.gain !== undefined) m.gain = change.gain;
		revokeResult();
		// 試聴とプレビューに使う、処理後の音をバックグラウンドで作る
		if (needsProcessing(m)) void makePreview(id);
	}

	function removeMaterial(id: number) {
		const m = live(id);
		if (!m || isExporting) return;
		revokeMaterial(m);
		void background.release(id).catch(() => {});
		void exporter.release(id).catch(() => {});
		materials = materials.filter((x) => x.id !== id);
		clips = clips.filter((c) => c.materialId !== id);
		if (!materials.length) kind = null;
		playhead = Math.min(playhead, totalLength(clips));
		revokeResult();
	}

	function addToSequence(id: number, index = clips.length) {
		const m = live(id);
		const duration = m?.probe?.duration;
		if (!m || m.error || !duration || isExporting) return;
		clips = insertMaterial(clips, index, id, duration, nextId++);
		revokeResult();
	}

	function editClips(next: Clip[]) {
		if (next === clips) return;
		clips = next;
		playhead = Math.min(playhead, totalLength(next));
		revokeResult();
	}

	function split() {
		editClips(splitAt(clips, playhead, nextId++));
	}

	function removeSelected(index = selectedIndex) {
		if (index < 0) return;
		editClips(removeClip(clips, index));
		selected = null;
	}

	function trim(index: number, edge: 'start' | 'end', value: number) {
		const duration = materialMap.get(clips[index]?.materialId)?.probe?.duration;
		if (duration) editClips(trimClip(clips, index, edge, value, duration));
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
		kind = null;
		playhead = 0;
		selected = null;
		message = '';
		errorMessage = '';
		revokeResult();
	}

	function revokeResult() {
		if (result) URL.revokeObjectURL(result.url);
		result = null;
	}

	async function exportSequence() {
		const currentKind = kind;
		if (!currentKind || !clips.length || isExporting) return;
		// File は $state.snapshot で複製できないため、必要な値だけを取り出す
		const parts = clips.flatMap((clip) => {
			const m = materialMap.get(clip.materialId);
			return m?.probe
				? [
						{
							clip: { ...clip },
							file: m.file,
							probe: m.probe,
							noise: { ...m.noise },
							gain: m.gain
						}
					]
				: [];
		});
		const format = currentKind === 'video' ? videoFormat : audioFormat;
		const plan =
			currentKind === 'video'
				? { kind: 'video' as const, format: videoFormat }
				: { kind: 'audio' as const, format: audioFormat };
		const firstName = parts[0]?.file.name ?? 'media';
		isExporting = true;
		progress = 0;
		errorMessage = '';
		revokeResult();
		const recent: string[] = [];
		try {
			const done = await exporter.run(async (ctx) => {
				const segments: Segment[] = [];
				for (const p of parts)
					segments.push({
						input: await ctx.mount(p.clip.materialId, p.file),
						start: p.clip.start,
						end: p.clip.end,
						probe: p.probe,
						noise: p.noise,
						gain: p.gain
					});
				const output = `output.${format}`;
				const args = buildEditArgs(segments, plan, output);
				await prepareNoise(
					ctx,
					parts.map((p) => p.noise)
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
						reencodedVideo: currentKind === 'video' && !canCopyVideo(segments, videoFormat)
					};
				} finally {
					await ctx.deleteFile(output);
					await ctx.deleteFile(RNNOISE_MODEL);
				}
			});
			const mime =
				currentKind === 'video' ? VIDEO_OUTPUT[videoFormat].mime : AUDIO_OUTPUT[audioFormat].mime;
			const blob = new Blob([new Uint8Array(done.data)], { type: mime });
			result = {
				blob,
				url: URL.createObjectURL(blob),
				name: outputName(firstName, format),
				reencodedVideo: done.reencodedVideo
			};
			progress = 100;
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
		if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || isExporting) return;
		if (e.key === 's' && !e.ctrlKey && !e.metaKey && !e.altKey && canSplit) {
			e.preventDefault();
			split();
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

	{#if kind && materials.length}
		<div class="mb-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
			<section>
				<h2 class="mb-2 font-medium text-gray-900">素材</h2>
				<div role="list" class="space-y-2">
					{#each materials as material (material.id)}
						<MaterialCard
							{material}
							disabled={isExporting}
							onNoise={(noise) => setAudio(material.id, { noise })}
							onGain={(gain) => setAudio(material.id, { gain })}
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
					{kind}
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
					onclick={split}
					disabled={isExporting || !canSplit}
					class="rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-50 disabled:opacity-40"
				>
					<Icon icon="mdi:content-cut" class="mr-1 inline h-4 w-4" />再生位置で分割（S）
				</button>
				<button
					onclick={() => removeSelected()}
					disabled={isExporting || selectedIndex < 0}
					class="rounded border border-gray-300 bg-white px-3 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40"
				>
					<Icon icon="mdi:delete" class="mr-1 inline h-4 w-4" />選択した区間を削除
				</button>
			</div>
			<Timeline
				{clips}
				materials={materialMap}
				bind:playhead
				bind:selected
				disabled={isExporting}
				onMove={(from, to) => editClips(moveClip(clips, from, to))}
				onTrim={trim}
				onRemove={(index) => removeSelected(index)}
				onDropMaterial={(id, index) => addToSequence(id, index)}
			/>
		</section>

		<section
			class="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4"
		>
			<div class="text-sm">
				<label for="media-editor-format" class="mb-1 block font-medium">出力形式</label>
				{#if kind === 'video'}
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
			{#if kind === 'video'}
				<p class="max-w-md flex-1 text-xs text-gray-600">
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
					disabled={isExporting || !clips.length || total <= 0}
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
					)}）{#if kind === 'video'}・映像は{result.reencodedVideo
							? '再エンコードしました'
							: '元のまま'}{/if}
				</p>
				{#if kind === 'video'}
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
