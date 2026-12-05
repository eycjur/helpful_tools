<script lang="ts">
	import { tools } from '$lib/data/tools';
	import Icon from '@iconify/svelte';
	import { onDestroy } from 'svelte';
	import { formatSize } from '../_shared/format-size';
	import {
		heightFor,
		outputMime,
		outputName,
		resizeImage,
		scaleSize,
		sizeError,
		widthFor,
		type OutputFormat,
		type Size
	} from './resize';

	const tool = tools.find((t) => t.name === 'image-resize');
	const PRESETS = [25, 50, 75, 100, 200];

	let file = $state<File | null>(null);
	let previewUrl = $state('');
	let bitmap: ImageBitmap | null = null;
	let original = $state<Size | null>(null);
	let width = $state<number | null>(null);
	let height = $state<number | null>(null);
	let locked = $state(true);
	let format = $state<OutputFormat>('original');
	let quality = $state(0.9);
	let isSaving = $state(false);
	let error = $state('');
	let saved = $state<{ url: string; name: string; size: number } | null>(null);
	let dragOver = $state(false);
	/** 画像を替えたら、進行中の保存結果を捨てるための世代番号 */
	let generation = 0;
	/** 読み込み中に別の画像を選んだら、前の読み込み結果を捨てるための番号 */
	let loadId = 0;

	const invalid = $derived(original ? sizeError(width, height) : null);
	const mime = $derived(file ? outputMime(file.type, format) : 'image/png');

	function clearSaved() {
		if (saved) URL.revokeObjectURL(saved.url);
		saved = null;
	}

	function clearAll() {
		generation++;
		loadId++;
		isSaving = false;
		clearSaved();
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		bitmap?.close();
		bitmap = null;
		file = null;
		previewUrl = '';
		original = null;
		width = height = null;
		error = '';
	}

	onDestroy(clearAll);

	async function load(files: FileList | File[]) {
		const f = Array.from(files).find((x) => x.type.startsWith('image/'));
		if (!f) {
			error = '画像ファイルを選択してください';
			return;
		}
		const current = ++loadId;
		let image: ImageBitmap;
		try {
			// 既定の imageOrientation: 'from-image' で EXIF の向きを反映した大きさになる
			image = await createImageBitmap(f);
		} catch {
			// 読めなければ、表示中の画像と設定は残す
			if (current === loadId) error = '画像を読み込めませんでした';
			return;
		}
		if (current !== loadId) {
			image.close();
			return;
		}
		clearAll();
		bitmap = image;
		file = f;
		previewUrl = URL.createObjectURL(f);
		original = { width: image.width, height: image.height };
		width = image.width;
		height = image.height;
	}

	function parse(value: string): number | null {
		return value === '' ? null : Number(value);
	}

	function onWidthInput(e: Event) {
		clearSaved();
		width = parse((e.target as HTMLInputElement).value);
		if (locked && original && width !== null && width >= 1) height = heightFor(width, original);
	}

	function onHeightInput(e: Event) {
		clearSaved();
		height = parse((e.target as HTMLInputElement).value);
		if (locked && original && height !== null && height >= 1) width = widthFor(height, original);
	}

	function onLockChange(e: Event) {
		clearSaved();
		locked = (e.target as HTMLInputElement).checked;
		// 固定に戻したら、幅に合わせて高さを元の縦横比に戻す
		if (locked && original && width !== null && width >= 1) height = heightFor(width, original);
	}

	function applyPreset(percent: number) {
		if (!original) return;
		clearSaved();
		({ width, height } = scaleSize(original, percent));
	}

	async function save() {
		if (!bitmap || !file || invalid || width === null || height === null || isSaving) return;
		const current = generation;
		const size = { width, height };
		const outMime = mime;
		isSaving = true;
		error = '';
		clearSaved();
		try {
			const blob = await resizeImage(bitmap, size, outMime, quality);
			if (current !== generation) return;
			saved = {
				url: URL.createObjectURL(blob),
				name: outputName(file.name, outMime, size),
				size: blob.size
			};
			download();
		} catch (e) {
			if (current === generation) error = e instanceof Error ? e.message : '書き出しに失敗しました';
		} finally {
			if (current === generation) isSaving = false;
		}
	}

	function download() {
		if (!saved) return;
		const a = document.createElement('a');
		a.href = saved.url;
		a.download = saved.name;
		a.click();
	}

	function onFileInput(e: Event) {
		const input = e.target as HTMLInputElement;
		if (input.files?.length) void load(input.files);
		input.value = '';
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		dragOver = false;
		if (e.dataTransfer?.files?.length) void load(e.dataTransfer.files);
	}
</script>

<div class="mx-auto max-w-2xl">
	<div class="mb-6 flex items-center">
		{#if tool?.icon}<Icon icon={tool.icon} class="mr-4 h-10 w-10" />{/if}
		<h1 class="text-3xl font-bold">{tool?.nameJa}</h1>
	</div>

	<label
		for="resize-file-input"
		ondragover={(e) => {
			e.preventDefault();
			dragOver = true;
		}}
		ondragleave={() => (dragOver = false)}
		ondrop={onDrop}
		class="mb-4 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition-colors focus-within:ring-2 focus-within:ring-blue-400 {dragOver
			? 'border-blue-400 bg-blue-50'
			: 'border-gray-300 bg-gray-50'}"
	>
		<Icon icon="mdi:image-plus" class="mb-2 h-10 w-10 text-gray-400" />
		<span class="text-gray-700">画像ファイルをドラッグ＆ドロップ、またはクリックして選択</span>
		<input
			id="resize-file-input"
			type="file"
			accept="image/*"
			onchange={onFileInput}
			class="sr-only"
		/>
	</label>

	{#if error}
		<p role="alert" class="mb-4 text-sm text-red-600">{error}</p>
	{/if}

	{#if file && original}
		<div class="mb-4 overflow-hidden rounded-lg border border-gray-200 bg-white">
			<img src={previewUrl} alt="元の画像" class="h-64 w-full bg-gray-50 object-contain" />
			<div class="flex items-center justify-between px-3 py-2 text-sm text-gray-600">
				<span class="truncate">{file.name}</span>
				<span class="shrink-0"
					>{original.width} × {original.height} px・{formatSize(file.size)}</span
				>
			</div>
		</div>

		<div class="mb-4 space-y-4 rounded-lg border border-gray-200 bg-white p-4">
			<div class="flex flex-wrap items-end gap-3">
				<label class="block text-sm font-medium text-gray-700">
					幅（px）
					<input
						type="number"
						min="1"
						step="1"
						value={width ?? ''}
						oninput={onWidthInput}
						class="mt-1 block w-32 rounded border border-gray-300 px-2 py-1"
					/>
				</label>
				<span class="pb-2 text-gray-500">×</span>
				<label class="block text-sm font-medium text-gray-700">
					高さ（px）
					<input
						type="number"
						min="1"
						step="1"
						value={height ?? ''}
						oninput={onHeightInput}
						class="mt-1 block w-32 rounded border border-gray-300 px-2 py-1"
					/>
				</label>
				<label class="flex items-center gap-2 pb-2 text-sm text-gray-700">
					<input type="checkbox" checked={locked} onchange={onLockChange} />
					縦横比を固定
				</label>
			</div>

			<div class="flex flex-wrap items-center gap-2 text-sm">
				<span class="text-gray-700">元の大きさの</span>
				{#each PRESETS as percent (percent)}
					<button
						type="button"
						onclick={() => applyPreset(percent)}
						class="rounded border border-gray-300 px-2 py-1 hover:bg-gray-100">{percent}%</button
					>
				{/each}
			</div>

			<div class="flex flex-wrap items-end gap-4">
				<label class="block text-sm font-medium text-gray-700">
					出力形式
					<select
						bind:value={format}
						onchange={clearSaved}
						class="mt-1 block rounded border border-gray-300 px-2 py-1"
					>
						<option value="original">元の形式のまま</option>
						<option value="png">PNG</option>
						<option value="jpeg">JPEG</option>
						<option value="webp">WebP</option>
					</select>
				</label>
				{#if mime !== 'image/png'}
					<label class="block text-sm font-medium text-gray-700">
						画質 <span class="text-xs text-gray-500">{Math.round(quality * 100)}%</span>
						<input
							type="range"
							min="0.1"
							max="1"
							step="0.01"
							bind:value={quality}
							oninput={clearSaved}
							class="mt-1 block w-48"
						/>
					</label>
				{/if}
			</div>
			{#if format === 'original' && mime !== file.type}
				<p class="text-xs text-gray-500">この形式では保存できないため、PNGで保存します</p>
			{/if}
		</div>

		{#if invalid}
			<p role="alert" class="mb-4 text-sm text-red-600">{invalid}</p>
		{/if}

		<div class="flex flex-wrap items-center gap-3">
			<button
				type="button"
				onclick={save}
				disabled={!!invalid || isSaving}
				class="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
				>{isSaving ? '書き出し中…' : 'サイズを変更して保存'}</button
			>
			<button
				type="button"
				onclick={clearAll}
				class="rounded bg-gray-500 px-4 py-2 text-white hover:bg-gray-600">クリア</button
			>
		</div>

		{#if saved}
			<div
				role="status"
				class="mt-4 flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm"
			>
				<span class="truncate text-green-800">{saved.name}（{formatSize(saved.size)}）</span>
				<button
					type="button"
					onclick={download}
					class="shrink-0 rounded bg-green-600 px-3 py-1 text-white hover:bg-green-700"
					>ダウンロード</button
				>
			</div>
		{/if}
	{/if}
</div>
