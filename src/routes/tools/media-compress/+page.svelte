<script lang="ts">
	import { tools } from '$lib/data/tools';
	import Icon from '@iconify/svelte';
	import { tick } from 'svelte';
	import { videoFileAccept } from '../_shared/video-file';
	import { audioFileAccept } from '../_shared/audio-file';
	import { imageFileAccept, pickFiles, type MediaKind } from './media-kind';
	import { acceptVideoSize } from './video/video-file-size';
	import ImagePanel from './image/ImagePanel.svelte';
	import VideoPanel from './video/VideoPanel.svelte';
	import AudioPanel from './audio/AudioPanel.svelte';

	const tool = tools.find((t) => t.name === 'media-compress');
	const accept = [imageFileAccept, videoFileAccept, audioFileAccept].join(',');
	const KIND_LABELS: Record<MediaKind, string> = { image: '画像', video: '動画', audio: '音声' };

	let kind = $state<MediaKind | null>(null);
	let panel = $state<{ add(files: File[]): void; isBusy(): boolean } | undefined>();
	let dragOver = $state(false);
	let message = $state('');

	async function handleFiles(list: FileList | File[]) {
		const picked = pickFiles(Array.from(list));
		if (!picked) {
			message = '画像・動画・音声のファイルを選択してください';
			return;
		}
		// 処理中に差し替えたり種類を切り替えたりすると、進行中の作業が失われるため受け付けない
		if (panel?.isBusy()) {
			message = '圧縮中のため追加できません。終わってから選択してください';
			return;
		}
		if (picked.kind === 'video' && !acceptVideoSize(picked.files[0])) return;
		const reason =
			picked.kind === 'image' ? '画像以外' : `${KIND_LABELS[picked.kind]}以外、または2つ目以降`;
		message = picked.skipped ? `${picked.skipped}件は対象外にしました（${reason}のファイル）` : '';
		if (kind !== picked.kind) {
			// 種類が変わったらパネルを作り直す（前の種類の作業内容は破棄される）
			kind = picked.kind;
			await tick();
			// 待つ間に別のファイルが選ばれて種類が変わっていたら、こちらは渡さない
			if (kind !== picked.kind) return;
		}
		panel?.add(picked.files);
	}

	function onFileInput(e: Event) {
		const input = e.target as HTMLInputElement;
		if (input.files?.length) void handleFiles(input.files);
		input.value = '';
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		dragOver = false;
		if (e.dataTransfer?.files?.length) void handleFiles(e.dataTransfer.files);
	}
</script>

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
		onclick={() => document.getElementById('media-compress-input')?.click()}
		onkeydown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				document.getElementById('media-compress-input')?.click();
			}
		}}
		class="mb-4 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition-colors {dragOver
			? 'border-blue-400 bg-blue-50'
			: 'border-gray-300 bg-gray-50'}"
	>
		<Icon icon="mdi:file-upload" class="mb-2 h-12 w-12 text-gray-400" />
		<p class="mb-1 text-gray-700">
			画像・動画・音声ファイルをドラッグ＆ドロップ、またはクリックして選択
		</p>
		<p class="text-xs text-gray-500">
			種類に合わせて設定が切り替わります。画像は複数枚、動画・音声は1つずつ処理します
		</p>
		<input
			id="media-compress-input"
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

	{#if kind === 'image'}
		<ImagePanel bind:this={panel} />
	{:else if kind === 'video'}
		<VideoPanel bind:this={panel} />
	{:else if kind === 'audio'}
		<AudioPanel bind:this={panel} />
	{/if}
</div>
