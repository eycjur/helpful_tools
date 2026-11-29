<script lang="ts">
	import Icon from '@iconify/svelte';
	import { onDestroy, onMount } from 'svelte';
	import type { FFmpeg as FFmpegType } from '@ffmpeg/ffmpeg';
	import { loadFfmpegCore } from '../../_shared/ffmpeg-core';
	import { formatSize } from '../../_shared/format-size';
	import { parseDuration, parseTime } from '../../_shared/ffmpeg-log';
	import { buildArgs, OUTPUT, outputName } from './audio-compress';
	import { customFrom, resolveSettings, type LevelKey } from './levels';
	import CompressOptions from './CompressOptions.svelte';

	type Result = { blob: Blob; url: string; name: string; keptOriginal: boolean };

	const lifecycle = new AbortController();
	let ffmpeg = $state.raw<FFmpegType | null>(null);
	let isLoading = $state(true);
	let file = $state<File | null>(null);
	let originalUrl = $state<string | null>(null);
	let result = $state<Result | null>(null);
	let isCompressing = $state(false);
	let progress = $state(0);
	let errorMessage = $state('');
	let level = $state<LevelKey | 'custom'>('medium');
	let custom = $state(customFrom('medium'));
	/** FFmpeg のログから読んだ入力の長さ（秒） */
	let duration = 0;

	async function loadFFmpeg() {
		isLoading = true;
		try {
			const { FFmpeg } = await import('@ffmpeg/ffmpeg');
			lifecycle.signal.throwIfAborted();
			const instance = new FFmpeg();
			ffmpeg = instance;
			instance.on('log', ({ message }) => {
				duration = parseDuration(message) ?? duration;
				const time = parseTime(message);
				if (time !== null && duration > 0)
					progress = Math.min(99, Math.round((time / duration) * 100));
			});
			await loadFfmpegCore(instance, lifecycle.signal);
		} catch (err) {
			if (lifecycle.signal.aborted) return;
			ffmpeg?.terminate();
			ffmpeg = null;
			errorMessage =
				'FFmpegの読み込みに失敗しました。ページを再読み込みしてください。' +
				(err instanceof Error ? ` (${err.message})` : '');
		} finally {
			if (!lifecycle.signal.aborted) isLoading = false;
		}
	}

	onMount(() => {
		void loadFFmpeg();
	});

	function revokeResult() {
		if (result) URL.revokeObjectURL(result.url);
		result = null;
	}

	onDestroy(() => {
		lifecycle.abort();
		ffmpeg?.terminate();
		revokeResult();
		if (originalUrl) URL.revokeObjectURL(originalUrl);
	});

	/** 親のページから、選ばれた音声ファイルを渡す */
	export function add(files: File[]) {
		revokeResult();
		if (originalUrl) URL.revokeObjectURL(originalUrl);
		file = files[0];
		originalUrl = URL.createObjectURL(file);
		errorMessage = '';
		progress = 0;
	}

	export function isBusy() {
		return isCompressing;
	}

	async function compress() {
		const source = file;
		if (!source || !ffmpeg?.loaded || isCompressing) return;
		const settings = $state.snapshot(resolveSettings(level, custom));
		isCompressing = true;
		progress = 0;
		duration = 0;
		errorMessage = '';
		revokeResult();
		const input = 'input' + (source.name.match(/\.[^.]+$/)?.[0] ?? '');
		const output = `output.${OUTPUT[settings.format].ext}`;
		let restartWorker = false;
		try {
			const args = buildArgs(input, output, settings);
			await ffmpeg.writeFile(input, new Uint8Array(await source.arrayBuffer()));
			restartWorker = true;
			if ((await ffmpeg.exec(args)) !== 0)
				throw new Error(
					'指定した設定で変換できませんでした。ファイルの破損や非対応の形式のほか、元のサンプルレートが低い音声（22.05 kHz以下など）にMP3で160 kbpsを超えるビットレートを指定した場合にも起こります。その場合はカスタムでサンプルレートを指定するか、ビットレートを下げてください'
				);
			restartWorker = false;
			const data = await ffmpeg.readFile(output);
			lifecycle.signal.throwIfAborted();
			if (!(data instanceof Uint8Array) || !data.length)
				throw new Error('FFmpegから予期しない出力が返されました');
			const compressed = new Blob([new Uint8Array(data)], { type: OUTPUT[settings.format].mime });
			// 小さくならなければ元のファイルを返す（PDF・画像圧縮と同じ）
			const keptOriginal = compressed.size >= source.size;
			const blob = keptOriginal ? source : compressed;
			result = {
				blob,
				url: URL.createObjectURL(blob),
				name: keptOriginal ? source.name : outputName(source.name, settings.format),
				keptOriginal
			};
			progress = 100;
			download();
		} catch (err) {
			if (lifecycle.signal.aborted) return;
			errorMessage = err instanceof Error ? err.message : String(err);
		} finally {
			if (!lifecycle.signal.aborted && ffmpeg) {
				if (restartWorker) {
					// エンコードに失敗した後は WASM 内部の状態が壊れる場合があるため作り直す
					ffmpeg.terminate();
					ffmpeg = null;
					await loadFFmpeg();
				} else {
					await ffmpeg.deleteFile(input).catch(() => {});
					await ffmpeg.deleteFile(output).catch(() => {});
				}
			}
			isCompressing = false;
		}
	}

	function clearAll() {
		if (isCompressing) return;
		revokeResult();
		if (originalUrl) URL.revokeObjectURL(originalUrl);
		originalUrl = null;
		file = null;
		errorMessage = '';
	}

	function download() {
		if (!result) return;
		const a = document.createElement('a');
		a.href = result.url;
		a.download = result.name;
		a.click();
	}
</script>

<div>
	<div class="mb-4 rounded-lg border border-gray-200 bg-white p-4">
		<CompressOptions bind:level bind:custom disabled={isCompressing} />
	</div>

	{#if isLoading}
		<p class="mb-4 flex items-center gap-2 text-sm text-gray-600">
			<span class="h-4 w-4 animate-spin rounded-full border-b-2 border-blue-600"></span>
			FFmpegを読み込み中...（初回は時間がかかります）
		</p>
	{/if}
	{#if errorMessage}
		<p role="alert" class="mb-4 text-sm text-red-600">{errorMessage}</p>
	{/if}

	{#if file && originalUrl}
		<div class="mb-4 flex flex-wrap items-center justify-end gap-2">
			<button
				onclick={compress}
				disabled={isCompressing || isLoading || !ffmpeg}
				class="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
			>
				{#if isCompressing}
					圧縮中... {progress}%
				{:else}
					<Icon icon="mdi:compress" class="mr-1 inline h-5 w-5" />音声を圧縮
				{/if}
			</button>
			<button
				onclick={clearAll}
				disabled={isCompressing}
				class="rounded bg-gray-500 px-4 py-2 text-white hover:bg-gray-600 disabled:opacity-50"
				>クリア</button
			>
		</div>

		{#if isCompressing}
			<div class="mb-4 h-2 w-full rounded-full bg-gray-200">
				<div
					class="h-2 rounded-full bg-blue-600 transition-all duration-300"
					style="width: {progress}%"
				></div>
			</div>
		{/if}

		<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
			<div class="rounded-lg border border-gray-200 bg-white p-4">
				<h3 class="mb-2 font-medium text-gray-900">元の音声</h3>
				<p class="mb-2 truncate text-sm" title={file.name}>
					{file.name}（{formatSize(file.size)}）
				</p>
				<audio src={originalUrl} controls class="w-full"></audio>
			</div>
			<div class="rounded-lg border border-gray-200 bg-white p-4">
				<div class="mb-2 flex items-center justify-between">
					<h3 class="font-medium text-gray-900">圧縮後</h3>
					{#if result}
						<button
							onclick={download}
							class="rounded bg-green-600 px-3 py-1 text-sm text-white hover:bg-green-700"
						>
							<Icon icon="mdi:download" class="mr-1 inline h-4 w-4" />ダウンロード
						</button>
					{/if}
				</div>
				{#if result}
					<p class="mb-2 text-sm text-gray-600">
						{formatSize(file.size)} → {formatSize(result.blob.size)}
						{#if result.keptOriginal}
							<span class="text-amber-700">（小さくならないため元のまま）</span>
						{:else}
							<span class="text-green-700"
								>（{(((file.size - result.blob.size) / file.size) * 100).toFixed(1)}% 削減）</span
							>
						{/if}
					</p>
					<audio src={result.url} controls class="w-full"></audio>
				{:else}
					<p class="text-sm text-gray-500">圧縮を実行すると、結果がここに表示されます</p>
				{/if}
			</div>
		</div>
	{/if}
</div>
