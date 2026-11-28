<script lang="ts">
	import Icon from '@iconify/svelte';
	import { onDestroy, untrack } from 'svelte';
	import { formatSize } from '../_shared/format-size';
	import {
		formatTime,
		GAINS,
		NOISE_METHODS,
		NOISE_STRENGTHS,
		PROCESSING_LEVELS,
		processingLevelOf,
		ROTATIONS,
		type ProcessingLevel,
		type AudioSetting,
		type NoiseMethod,
		type NoiseStrength,
		type Rotation,
		type VideoSetting
	} from './media-edit';
	import {
		displayLevels,
		MATERIAL_DRAG_TYPE,
		materialColor,
		needsProcessing,
		processedAudioUrl,
		type Material
	} from './types';
	import Waveform from './Waveform.svelte';
	import { setPlaybackGain } from './playback-gain';

	let {
		material,
		disabled = false,
		onAudio,
		onVideo,
		onPreview,
		onAdd,
		onAddSound,
		onRemove
	}: {
		material: Material;
		disabled?: boolean;
		onAudio: (change: Partial<AudioSetting>) => void;
		onVideo: (change: Partial<VideoSetting>) => void;
		/** 処理後の音を作り直す（失敗したとき） */
		onPreview: () => void;
		onAdd: () => void;
		/** 無音を除いた区間をシーケンスに追加する */
		onAddSound: () => void;
		onRemove: () => void;
	} = $props();

	const duration = $derived(material.probe?.duration ?? null);
	const ready = $derived(duration !== null && !material.error);
	const hasAudio = $derived(material.probe?.hasAudio ?? false);
	const hasVideo = $derived(material.probe?.videoCodec != null);
	const processing = $derived(needsProcessing(material.audio));
	const level = $derived(processingLevelOf(material.audio));
	/** 素材の試聴に流す音。処理後の音があればそれ、なければ元の音 */
	const listenUrl = $derived(processedAudioUrl(material) ?? material.url);
	const showsProcessed = $derived(
		material.preview !== null &&
			material.preview.levels !== null &&
			displayLevels(material) === material.preview.levels
	);
	/** ⓘ に出す素材の情報 */
	const info = $derived.by(() => {
		const p = material.probe;
		const lines = [`サイズ: ${formatSize(material.file.size)}`, `長さ: ${formatTime(duration)}`];
		if (p?.videoCodec)
			lines.push(
				`映像: ${p.videoCodec}${p.width ? `・${p.width}×${p.height}` : ''}${p.fps ? `・${p.fps} fps` : ''}`
			);
		if (p?.hasAudio)
			lines.push(`音声: ${p.audioChannels ? `${p.audioChannels} チャンネル` : 'あり'}`);
		else if (p) lines.push('音声: なし');
		return lines;
	});

	let audio = $state<HTMLAudioElement | undefined>();
	let listening = $state(false);
	let time = $state(0);

	// 流す音が変わったら（処理後の音ができた・設定を変えた）、同じ位置から流し直す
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

	// 音量の倍率は処理後の音に含めず、再生しながらかける（倍率を変えてもすぐ反映される）
	$effect(() => {
		if (audio) setPlaybackGain(audio, material.audio.gain);
	});

	function toggleListen() {
		if (!audio) return;
		setPlaybackGain(audio, material.audio.gain);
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

	function value(e: Event): string {
		return (e.currentTarget as HTMLSelectElement | HTMLInputElement).value;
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
		</p>
		<!-- 素材の情報は ⓘ にホバー（またはフォーカス）したときだけ出す -->
		<span class="group relative shrink-0">
			<button
				type="button"
				aria-label="素材の情報"
				class="block rounded-full text-gray-500 hover:text-gray-800"
			>
				<Icon icon="mdi:information-outline" class="h-4 w-4" />
			</button>
			<span
				role="tooltip"
				class="invisible absolute top-6 right-0 z-40 w-max max-w-64 rounded bg-gray-800 px-2 py-1 text-xs whitespace-pre-line text-white shadow group-focus-within:visible group-hover:visible"
				>{info.join('\n')}</span
			>
		</span>
		<button
			onclick={onAdd}
			disabled={disabled || !ready}
			title="素材全体をシーケンスの末尾に追加します"
			class="rounded border border-blue-300 px-2 py-0.5 text-xs text-blue-700 hover:bg-blue-50 disabled:opacity-40"
			>追加</button
		>
		{#if hasAudio}
			<button
				onclick={onAddSound}
				disabled={disabled || !ready || material.detecting}
				title="無音（-40 dB 以下が 0.5 秒以上続く部分）を除いた区間に分けて、シーケンスの末尾に追加します"
				class="rounded border border-blue-300 px-2 py-0.5 text-xs text-blue-700 hover:bg-blue-50 disabled:opacity-40"
				>{material.detecting ? '検出中...' : '無音カット'}</button
			>
		{/if}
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
						gain={material.audio.gain}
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
		{:else if showsProcessed}
			<p class="mb-2 text-xs text-gray-500">処理後の音を再生・表示しています</p>
		{/if}

		<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
			{#if hasAudio}
				<label class="flex items-center gap-1">
					<span class="text-gray-700">音の処理</span>
					<select
						value={level}
						onchange={(e) => {
							const next = PROCESSING_LEVELS[value(e) as ProcessingLevel];
							onAudio({ noise: { ...next.noise }, highpass: next.highpass, gate: next.gate });
						}}
						{disabled}
						class="rounded border border-gray-300 px-1 py-0.5"
					>
						{#each Object.entries(PROCESSING_LEVELS) as [key, item] (key)}
							<option value={key}>{item.label}</option>
						{/each}
						{#if level === 'custom'}
							<option value="custom" disabled>カスタム</option>
						{/if}
					</select>
				</label>
				<label class="flex items-center gap-1">
					<span class="text-gray-700">音量</span>
					<select
						value={String(material.audio.gain)}
						onchange={(e) => onAudio({ gain: Number(value(e)) })}
						{disabled}
						class="rounded border border-gray-300 px-1 py-0.5"
					>
						{#each GAINS as gain (gain)}
							<option value={String(gain)}>×{gain}</option>
						{/each}
					</select>
				</label>
			{/if}
			<!-- 処理後の音は設定を変えると自動で作る。失敗したときだけ作り直せる -->
			{#if processing}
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
		{#if hasAudio}
			<p class="mt-1 text-xs text-gray-600">
				{level === 'custom' ? '詳細で個別に設定しています' : PROCESSING_LEVELS[level].note}
			</p>
		{/if}

		<!-- 個々の設定は折りたたみの中に置く -->
		<details class="mt-1 text-sm">
			<summary class="cursor-pointer text-xs text-gray-600 select-none hover:text-gray-900"
				>詳細</summary
			>
			<div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-gray-50 p-2">
				{#if hasAudio}
					<label class="flex items-center gap-1">
						<span class="text-gray-700">ノイズ軽減</span>
						<select
							value={material.audio.noise.method}
							onchange={(e) =>
								onAudio({ noise: { ...material.audio.noise, method: value(e) as NoiseMethod } })}
							{disabled}
							class="rounded border border-gray-300 bg-white px-1 py-0.5"
						>
							{#each Object.entries(NOISE_METHODS) as [key, method] (key)}
								<option value={key}>{method.label}</option>
							{/each}
						</select>
					</label>
					{#if material.audio.noise.method !== 'none'}
						<label class="flex items-center gap-1">
							<span class="text-gray-700">強さ</span>
							<select
								value={material.audio.noise.strength}
								onchange={(e) =>
									onAudio({
										noise: { ...material.audio.noise, strength: value(e) as NoiseStrength }
									})}
								{disabled}
								class="rounded border border-gray-300 bg-white px-1 py-0.5"
							>
								{#each Object.entries(NOISE_STRENGTHS) as [key, label] (key)}
									<option value={key}>{label}</option>
								{/each}
							</select>
						</label>
					{/if}
					<label
						class="flex items-center gap-1"
						title="80 Hz未満の空調・机の振動などの低い音を切ります"
					>
						<input
							type="checkbox"
							checked={material.audio.highpass}
							onchange={(e) => onAudio({ highpass: (e.currentTarget as HTMLInputElement).checked })}
							{disabled}
						/>
						<span class="text-gray-700">低音カット</span>
					</label>
					<label
						class="flex items-center gap-1"
						title="話し声の合間など、小さな音だけの部分をさらに下げます"
					>
						<input
							type="checkbox"
							checked={material.audio.gate}
							onchange={(e) => onAudio({ gate: (e.currentTarget as HTMLInputElement).checked })}
							{disabled}
						/>
						<span class="text-gray-700">合間の雑音を消す</span>
					</label>
				{/if}
				{#if hasVideo}
					<label class="flex items-center gap-1">
						<span class="text-gray-700">回転</span>
						<select
							value={String(material.video.rotate)}
							onchange={(e) => onVideo({ rotate: Number(value(e)) as Rotation })}
							{disabled}
							class="rounded border border-gray-300 bg-white px-1 py-0.5"
						>
							{#each ROTATIONS as rotate (rotate)}
								<option value={String(rotate)}>{rotate === 0 ? 'なし' : `右に${rotate}°`}</option>
							{/each}
						</select>
					</label>
					<label class="flex items-center gap-1">
						<input
							type="checkbox"
							checked={material.video.flip}
							onchange={(e) => onVideo({ flip: (e.currentTarget as HTMLInputElement).checked })}
							{disabled}
						/>
						<span class="text-gray-700">左右反転</span>
					</label>
				{/if}
				{#if material.audio.noise.method !== 'none'}
					<p class="w-full text-xs text-gray-600">
						{NOISE_METHODS[material.audio.noise.method].note}
					</p>
				{/if}
			</div>
		</details>
		{#if material.audio.gain > 1}
			<p class="mt-1 text-xs text-amber-700">
				音量を上げると、大きな音の部分が割れる（歪む）ことがあります
			</p>
		{/if}
		{#if material.previewError}
			<p class="mt-1 text-xs text-red-600">{material.previewError}</p>
		{/if}
	{/if}
</div>
