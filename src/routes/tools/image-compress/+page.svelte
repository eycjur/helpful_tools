<script lang="ts">
	import { tools } from '$lib/data/tools';
	import Icon from '@iconify/svelte';
	import { zipSync } from 'fflate';
	import { onDestroy } from 'svelte';
	import { compressImage, uniqueNames, type CompressedImage } from './image-compress';
	import { customFrom, resolveSettings, type LevelKey } from './levels';
	import { formatSize } from '../_shared/format-size';
	import CompressOptions from './CompressOptions.svelte';

	const tool = tools.find((t) => t.name === 'image-compress');

	type Entry = { id: number; file: File; result?: CompressedImage; url?: string; error?: string };

	let entries = $state<Entry[]>([]);
	let nextId = 1;
	let level = $state<LevelKey | 'custom'>('medium');
	let custom = $state(customFrom('medium'));
	let dragOver = $state(false);
	let isCompressing = $state(false);
	let done = $state(0);
	let message = $state('');
	/** クリア・ファイル追加で進行中の圧縮結果を捨てるための世代番号 */
	let generation = 0;

	const finished = $derived(entries.filter((e) => e.result));
	const totals = $derived(
		finished.reduce(
			(sum, e) => ({ before: sum.before + e.file.size, after: sum.after + e.result!.blob.size }),
			{ before: 0, after: 0 }
		)
	);

	function revokeUrls() {
		for (const e of entries) if (e.url) URL.revokeObjectURL(e.url);
	}

	function addFiles(list: FileList | File[]) {
		const images = Array.from(list).filter((f) => f.type.startsWith('image/'));
		if (!images.length) {
			message = '画像ファイルを選択してください';
			return;
		}
		message = '';
		stop();
		// 追加後は全体を圧縮し直すため、前回の結果は捨てる
		revokeUrls();
		entries = [
			...entries.map((e) => ({ id: e.id, file: e.file })),
			...images.map((file) => ({ id: nextId++, file }))
		];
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

	/** 進行中の圧縮をやめる（終わった1枚分の結果は捨てる） */
	function stop() {
		generation++;
		isCompressing = false;
	}

	async function compressAll() {
		if (isCompressing || !entries.length) return;
		const current = ++generation;
		// $state のProxyのまま渡さず、処理中に設定を変えられても影響しないようにする
		const settings = $state.snapshot(resolveSettings(level, custom));
		revokeUrls();
		entries = entries.map((e) => ({ id: e.id, file: e.file }));
		isCompressing = true;
		done = 0;
		message = '';
		for (const entry of entries) {
			let update: Partial<Entry>;
			try {
				const result = await compressImage(entry.file, settings);
				update = { result, url: URL.createObjectURL(result.blob) };
			} catch (err) {
				update = { error: err instanceof Error ? err.message : String(err) };
			}
			if (current !== generation) {
				if (update.url) URL.revokeObjectURL(update.url);
				return;
			}
			const index = entries.findIndex((e) => e.id === entry.id);
			entries[index] = { ...entries[index], ...update };
			done++;
		}
		isCompressing = false;
	}

	function remove(id: number) {
		const entry = entries.find((e) => e.id === id);
		if (entry?.url) URL.revokeObjectURL(entry.url);
		entries = entries.filter((e) => e.id !== id);
	}

	function clearAll() {
		stop();
		revokeUrls();
		entries = [];
		message = '';
	}

	onDestroy(clearAll);

	function save(url: string, name: string) {
		const a = document.createElement('a');
		a.href = url;
		a.download = name;
		a.click();
	}

	async function downloadZip() {
		const names = uniqueNames(finished.map((e) => e.result!.name));
		const files: Record<string, Uint8Array> = {};
		for (const [i, e] of finished.entries())
			files[names[i]] = new Uint8Array(await e.result!.blob.arrayBuffer());
		// 画像は圧縮済みのため、ZIPでは圧縮せずにまとめる
		const zip = zipSync(files, { level: 0 });
		const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }));
		save(url, 'images_compressed.zip');
		// クリック直後に解放するとダウンロードが始まらないブラウザがあるため、少し待つ
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	function reduction(before: number, after: number) {
		return before ? ((before - after) / before) * 100 : 0;
	}
</script>

<div class="mx-auto max-w-4xl">
	<div class="mb-6 flex items-center">
		{#if tool?.icon}<Icon icon={tool.icon} class="mr-4 h-10 w-10" />{/if}
		<h1 class="text-3xl font-bold">{tool?.nameJa}</h1>
	</div>

	<div class="mb-4 rounded-lg border border-gray-200 bg-white p-4">
		<CompressOptions bind:level bind:custom />
	</div>

	<div
		role="button"
		tabindex="0"
		aria-label="画像ファイルをドラッグ&ドロップまたはクリックして選択"
		ondragover={(e) => {
			e.preventDefault();
			dragOver = true;
		}}
		ondragleave={() => (dragOver = false)}
		ondrop={onDrop}
		onclick={() => document.getElementById('image-compress-input')?.click()}
		onkeydown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				document.getElementById('image-compress-input')?.click();
			}
		}}
		class="mb-4 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition-colors {dragOver
			? 'border-blue-400 bg-blue-50'
			: 'border-gray-300 bg-gray-50'}"
	>
		<Icon icon="mdi:image-plus" class="mb-2 h-12 w-12 text-gray-400" />
		<p class="mb-1 text-gray-700">画像ファイルをドラッグ＆ドロップ、またはクリックして選択</p>
		<p class="text-xs text-gray-500">複数選択できます。PNG / JPEG / WebP など</p>
		<input
			id="image-compress-input"
			type="file"
			accept="image/*"
			multiple
			onchange={onFileInput}
			class="hidden"
		/>
	</div>

	{#if message}
		<p role="alert" class="mb-4 text-sm text-red-600">{message}</p>
	{/if}

	{#if entries.length}
		<div class="mb-4 flex flex-wrap items-center justify-end gap-2">
			{#if isCompressing}
				<span class="mr-auto text-sm text-gray-600">圧縮中... {done} / {entries.length}</span>
			{/if}
			<button
				onclick={compressAll}
				disabled={isCompressing}
				class="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
			>
				<Icon icon="mdi:compress" class="mr-1 inline h-5 w-5" />画像を圧縮
			</button>
			{#if finished.length > 1}
				<button
					onclick={downloadZip}
					disabled={isCompressing}
					class="rounded bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:opacity-50"
				>
					<Icon icon="mdi:folder-zip" class="mr-1 inline h-5 w-5" />まとめてダウンロード（ZIP）
				</button>
			{/if}
			<button onclick={clearAll} class="rounded bg-gray-500 px-4 py-2 text-white hover:bg-gray-600"
				>クリア</button
			>
		</div>

		{#if finished.length && !isCompressing}
			{@const total = reduction(totals.before, totals.after)}
			<p class="mb-3 rounded bg-green-50 p-2 text-center text-sm text-green-800">
				合計 {formatSize(totals.before)} → {formatSize(totals.after)}（{total.toFixed(1)}% 削減）
			</p>
		{/if}

		<ul class="space-y-2">
			{#each entries as e (e.id)}
				<li class="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-2">
					{#if e.url}
						<img src={e.url} alt="" class="h-16 w-16 shrink-0 rounded bg-gray-50 object-contain" />
					{:else}
						<div class="flex h-16 w-16 shrink-0 items-center justify-center rounded bg-gray-100">
							<Icon icon="mdi:image" class="h-8 w-8 text-gray-300" />
						</div>
					{/if}
					<div class="min-w-0 flex-1 text-sm">
						<p class="truncate font-medium" title={e.file.name}>{e.file.name}</p>
						{#if e.result}
							{@const r = e.result}
							<p class="text-gray-600">
								{formatSize(e.file.size)} → {formatSize(r.blob.size)}
								{#if r.keptOriginal}
									<span class="text-amber-700"
										>（小さくならないため元のまま。メタデータも残っています）</span
									>
								{:else}
									<span class="text-green-700"
										>（{reduction(e.file.size, r.blob.size).toFixed(1)}% 削減）</span
									>
								{/if}
							</p>
							<p class="text-xs text-gray-500">
								{r.original.width}×{r.original.height}
								{#if r.output.width !== r.original.width}→ {r.output.width}×{r.output.height}{/if}
							</p>
						{:else if e.error}
							<p class="text-red-600">{e.error}</p>
						{:else}
							<p class="text-gray-500">{formatSize(e.file.size)}</p>
						{/if}
					</div>
					{#if e.result}
						<button
							onclick={() => save(e.url!, e.result!.name)}
							class="rounded bg-green-600 px-3 py-1 text-sm text-white hover:bg-green-700"
							>ダウンロード</button
						>
					{/if}
					<button
						onclick={() => remove(e.id)}
						disabled={isCompressing}
						aria-label="{e.file.name}を削除"
						class="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
					>
						<Icon icon="mdi:close" class="h-5 w-5" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
