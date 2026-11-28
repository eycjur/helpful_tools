<script lang="ts">
	import Icon from '@iconify/svelte';
	import { onDestroy, untrack } from 'svelte';
	import { formatSize } from '../_shared/format-size';
	import {
		formatTime,
		GAINS,
		NOISE_METHODS,
		NOISE_STRENGTHS,
		type NoiseMethod,
		type NoiseSetting,
		type NoiseStrength
	} from './media-edit';
	import {
		displayLevels,
		MATERIAL_DRAG_TYPE,
		materialColor,
		processedAudioUrl,
		needsProcessing,
		type Material
	} from './types';
	import Waveform from './Waveform.svelte';

	let {
		material,
		disabled = false,
		onNoise,
		onGain,
		onPreview,
		onAdd,
		onRemove
	}: {
		material: Material;
		disabled?: boolean;
		onNoise: (noise: NoiseSetting) => void;
		onGain: (gain: number) => void;
		onPreview: () => void;
		onAdd: () => void;
		onRemove: () => void;
	} = $props();

	const duration = $derived(material.probe?.duration ?? null);
	const ready = $derived(duration !== null && !material.error);
	const hasAudio = $derived(material.probe?.hasAudio ?? false);
	/** 素材の試聴に流す音。ノイズ軽減後の音があればそれ、なければ元の音 */
	const listenUrl = $derived(processedAudioUrl(material) ?? material.url);

	let audio = $state<HTMLAudioElement | undefined>();
	let listening = $state(false);
	let time = $state(0);

	// 流す音が変わったら（軽減後の音ができた・設定を変えた）、同じ位置から流し直す
	$effect(() => {
		const url = listenUrl;
		const el = audio;
		untrack(() => {
			if (!el || el.getAttribute('src') === url) return;
			const at = el.currentTime;
			const resume = !el.paused;
			el.setAttribute('src', url);
			el.addEventListener(
				'loadedmetadata',
				() => {
					el.currentTime = at;
					if (resume) void el.play().catch(() => {});
				},
				{ once: true }
			);
		});
	});

	function toggleListen() {
		if (!audio) return;
		if (audio.paused) void audio.play().catch(() => (listening = false));
		else audio.pause();
	}

	/** 音量のグラフをクリックした位置へ動かす（再生中も止めずに動かす） */
	function seek(e: MouseEvent) {
		if (!audio || duration === null) return;
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
		audio.currentTime = time = Math.max(0, Math.min(1, ratio)) * duration;
	}

	onDestroy(() => audio?.pause());

	function onDragStart(e: DragEvent) {
		if (!ready || !e.dataTransfer) return;
		e.dataTransfer.setData(MATERIAL_DRAG_TYPE, String(material.id));
		e.dataTransfer.effectAllowed = 'copy';
	}
</script>

<div class="rounded-lg border border-gray-200 bg-white p-3">
	<div
		role="listitem"
		draggable={ready && !disabled}
		ondragstart={onDragStart}
		class="mb-2 flex items-center gap-2 {ready && !disabled ? 'cursor-grab' : ''}"
		title={ready ? 'シーケンスへドラッグして追加できます' : ''}
	>
		<Icon icon="mdi:drag-vertical" class="h-5 w-5 shrink-0 text-gray-400" />
		<p class="min-w-0 flex-1 truncate text-sm" title={material.file.name}>
			{material.file.name}
			<span class="text-gray-500">（{formatSize(material.file.size)}・{formatTime(duration)}）</span
			>
		</p>
		<button
			onclick={onAdd}
			disabled={disabled || !ready}
			class="rounded border border-blue-300 px-2 py-0.5 text-xs text-blue-700 hover:bg-blue-50 disabled:opacity-40"
			>シーケンスに追加</button
		>
		<button
			onclick={onRemove}
			{disabled}
			aria-label="素材を削除"
			class="rounded p-1 text-red-600 hover:bg-red-50 disabled:opacity-30"
		>
			<Icon icon="mdi:close" class="h-4 w-4" />
		</button>
	</div>

	{#if material.error}
		<p class="text-sm text-red-600">{material.error}</p>
	{:else if duration === null}
		<p class="text-xs text-gray-500">素材の情報を読み取り中...</p>
	{:else}
		<div class="mb-2 flex items-center gap-2">
			{#if hasAudio}
				<button
					onclick={toggleListen}
					aria-label={listening ? '素材の一時停止' : '素材を再生'}
					class="shrink-0 rounded-full border border-gray-300 p-1 text-gray-700 hover:bg-gray-50"
				>
					<Icon icon={listening ? 'mdi:pause' : 'mdi:play'} class="h-4 w-4" />
				</button>
				<audio
					bind:this={audio}
					preload="metadata"
					onplay={() => (listening = true)}
					onpause={() => (listening = false)}
					ontimeupdate={() => (time = audio?.currentTime ?? 0)}
					class="hidden"
				></audio>
			{/if}
			<!-- クリックで再生位置を動かし、ドラッグでシーケンスへ追加する -->
			<div
				role="presentation"
				draggable={ready && !disabled}
				ondragstart={onDragStart}
				onclick={hasAudio ? seek : undefined}
				title="クリックで再生位置を移動、ドラッグでシーケンスへ追加"
				class="relative h-10 min-w-0 flex-1 rounded bg-gray-50 {ready && !disabled
					? 'cursor-pointer'
					: ''}"
			>
				{#if hasAudio}
					<Waveform
						levels={displayLevels(material)}
						start={0}
						end={duration}
						color={materialColor(material.id)}
					/>
					<div
						class="pointer-events-none absolute inset-y-0 w-0.5 bg-red-500"
						style="left: {(time / duration) * 100}%"
					></div>
				{:else}
					<p class="px-2 py-3 text-xs text-gray-500">音声なし</p>
				{/if}
			</div>
			{#if hasAudio}
				<span class="shrink-0 font-mono text-xs text-gray-600">{formatTime(time)}</span>
			{/if}
		</div>
		{#if hasAudio && !material.levels}
			<p class="mb-2 text-xs text-gray-500">音量のグラフを作成中...</p>
		{:else if hasAudio && material.preview && displayLevels(material) === material.preview.levels}
			<p class="mb-2 text-xs text-gray-500">処理後の音を再生・表示しています</p>
		{/if}

		{#if hasAudio}
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
				<label class="flex items-center gap-1">
					<span class="text-gray-700">ノイズ軽減</span>
					<select
						value={material.noise.method}
						onchange={(e) =>
							onNoise({
								...material.noise,
								method: (e.currentTarget as HTMLSelectElement).value as NoiseMethod
							})}
						{disabled}
						class="rounded border border-gray-300 px-1 py-0.5"
					>
						{#each Object.entries(NOISE_METHODS) as [key, method] (key)}
							<option value={key}>{method.label}</option>
						{/each}
					</select>
				</label>
				{#if material.noise.method !== 'none'}
					<label class="flex items-center gap-1">
						<span class="text-gray-700">強さ</span>
						<select
							value={material.noise.strength}
							onchange={(e) =>
								onNoise({
									...material.noise,
									strength: (e.currentTarget as HTMLSelectElement).value as NoiseStrength
								})}
							{disabled}
							class="rounded border border-gray-300 px-1 py-0.5"
						>
							{#each Object.entries(NOISE_STRENGTHS) as [key, label] (key)}
								<option value={key}>{label}</option>
							{/each}
						</select>
					</label>
				{/if}
				<label class="flex items-center gap-1">
					<span class="text-gray-700">音量</span>
					<select
						value={String(material.gain)}
						onchange={(e) => onGain(Number((e.currentTarget as HTMLSelectElement).value))}
						{disabled}
						class="rounded border border-gray-300 px-1 py-0.5"
					>
						{#each GAINS as gain (gain)}
							<option value={String(gain)}>×{gain}</option>
						{/each}
					</select>
				</label>
				<!-- 処理後の音は設定を変えると自動で作る。失敗したときだけ作り直せる -->
				{#if needsProcessing(material)}
					{#if material.previewing}
						<span class="text-xs text-gray-500">処理後の音を作成中...</span>
					{:else if material.previewError}
						<button
							onclick={onPreview}
							{disabled}
							class="rounded border border-gray-300 px-2 py-0.5 text-xs hover:bg-gray-50 disabled:opacity-40"
							>作り直す</button
						>
					{/if}
				{/if}
			</div>
			{#if material.noise.method !== 'none'}
				<p class="mt-1 text-xs text-gray-600">{NOISE_METHODS[material.noise.method].note}</p>
			{/if}
			{#if material.gain > 1}
				<p class="mt-1 text-xs text-amber-700">
					音量を上げると、大きな音の部分が割れる（歪む）ことがあります
				</p>
			{/if}
			{#if material.previewError}
				<p class="mt-1 text-xs text-red-600">{material.previewError}</p>
			{/if}
		{/if}
	{/if}
</div>
