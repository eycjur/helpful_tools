<script lang="ts">
	import Icon from '@iconify/svelte';
	import { formatSize } from '../_shared/format-size';
	import {
		formatTime,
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
		type Material
	} from './types';
	import Waveform from './Waveform.svelte';

	let {
		material,
		disabled = false,
		onNoise,
		onPreview,
		onAdd,
		onRemove
	}: {
		material: Material;
		disabled?: boolean;
		onNoise: (noise: NoiseSetting) => void;
		onPreview: () => void;
		onAdd: () => void;
		onRemove: () => void;
	} = $props();

	const duration = $derived(material.probe?.duration ?? null);
	const ready = $derived(duration !== null && !material.error);
	const hasAudio = $derived(material.probe?.hasAudio ?? false);
	const previewIsCurrent = $derived(processedAudioUrl(material) !== null);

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
		<!-- 音量のグラフからもシーケンスへドラッグできる -->
		<div
			role="presentation"
			draggable={ready && !disabled}
			ondragstart={onDragStart}
			title="シーケンスへドラッグして追加できます"
			class="mb-2 h-10 rounded bg-gray-50 {ready && !disabled ? 'cursor-grab' : ''}"
		>
			{#if hasAudio}
				<Waveform
					levels={displayLevels(material)}
					start={0}
					end={duration}
					color={materialColor(material.id)}
				/>
			{:else}
				<p class="px-2 py-3 text-xs text-gray-500">音声なし</p>
			{/if}
		</div>
		{#if hasAudio && !material.levels}
			<p class="mb-2 text-xs text-gray-500">音量のグラフを作成中...</p>
		{:else if hasAudio && material.preview && displayLevels(material) === material.preview.levels}
			<p class="mb-2 text-xs text-gray-500">ノイズ軽減後の音量を表示しています</p>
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
					<!-- ノイズ軽減後の音は設定を変えると自動で作る。失敗したときだけ作り直せる -->
					{#if material.previewing}
						<span class="text-xs text-gray-500">ノイズ軽減後の音を作成中...</span>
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
			{#if material.previewError}
				<p class="mt-1 text-xs text-red-600">{material.previewError}</p>
			{/if}
			{#if material.preview && material.noise.method !== 'none'}
				<div class="mt-2 grid gap-2 text-xs sm:grid-cols-2">
					<div>
						<p class="mb-1 text-gray-600">元の音</p>
						<audio src={material.url} controls preload="none" class="w-full"></audio>
					</div>
					<div>
						<p class="mb-1 text-gray-600">
							ノイズ軽減後{previewIsCurrent ? '' : '（設定を変えたため古い結果です）'}
						</p>
						<audio src={material.preview.url} controls class="w-full"></audio>
					</div>
				</div>
			{/if}
		{/if}
	{/if}
</div>
