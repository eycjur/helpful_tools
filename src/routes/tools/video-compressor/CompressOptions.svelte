<script lang="ts">
	import {
		customFrom,
		LEVEL_KEYS,
		LEVELS,
		type LevelKey,
		type VideoCompressSettings
	} from './levels';

	let {
		level = $bindable(),
		custom = $bindable(),
		disabled = false
	}: { level: LevelKey | 'custom'; custom: VideoCompressSettings; disabled?: boolean } = $props();

	/** カスタムを開いたときは、直前に選んでいたレベルの設定を初期値にする */
	function selectLevel(next: LevelKey | 'custom') {
		if (next === 'custom' && level !== 'custom') custom = customFrom(level);
		level = next;
	}

	const RESOLUTION_OPTIONS: { value: number | null; label: string }[] = [
		{ value: null, label: '縮小しない' },
		{ value: 2160, label: '2160p（4K）' },
		{ value: 1440, label: '1440p' },
		{ value: 1080, label: '1080p（フルHD）' },
		{ value: 720, label: '720p（HD）' },
		{ value: 480, label: '480p' },
		{ value: 360, label: '360p' },
		{ value: 240, label: '240p' }
	];
	const VIDEO_BITRATE_OPTIONS = [
		{ value: 8_000_000, label: '8 Mbps' },
		{ value: 6_000_000, label: '6 Mbps' },
		{ value: 4_000_000, label: '4 Mbps' },
		{ value: 2_500_000, label: '2.5 Mbps' },
		{ value: 2_000_000, label: '2 Mbps' },
		{ value: 1_500_000, label: '1.5 Mbps' },
		{ value: 1_000_000, label: '1 Mbps' },
		{ value: 750_000, label: '750 kbps' },
		{ value: 500_000, label: '500 kbps' },
		{ value: 300_000, label: '300 kbps' }
	];
	const AUDIO_BITRATE_OPTIONS = [
		{ value: 192_000, label: '192 kbps' },
		{ value: 128_000, label: '128 kbps' },
		{ value: 96_000, label: '96 kbps' },
		{ value: 64_000, label: '64 kbps' }
	];
</script>

<fieldset class="space-y-1" {disabled}>
	<legend class="mb-1 text-sm font-medium">圧縮レベル</legend>
	{#each [...LEVEL_KEYS, 'custom' as const] as key (key)}
		<label class="flex flex-wrap items-baseline gap-x-2 text-sm">
			<input type="radio" name="level" checked={level === key} onchange={() => selectLevel(key)} />
			<span>{key === 'custom' ? 'カスタム' : LEVELS[key].label}</span>
			<span class="text-xs text-gray-600"
				>{key === 'custom' ? '項目ごとに調整' : LEVELS[key].note}</span
			>
		</label>
	{/each}
</fieldset>

{#if level === 'custom'}
	<fieldset
		{disabled}
		class="mt-3 flex flex-wrap gap-4 rounded border border-gray-200 bg-gray-50 p-3"
	>
		<div>
			<label for="max-short-edge" class="mb-1 block text-xs text-gray-600">解像度の上限</label>
			<select
				id="max-short-edge"
				bind:value={custom.maxShortEdge}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each RESOLUTION_OPTIONS as o (o.value)}
					<option value={o.value}>{o.label}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="video-bitrate" class="mb-1 block text-xs text-gray-600">映像ビットレート</label>
			<select
				id="video-bitrate"
				bind:value={custom.videoBitsPerSecond}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each VIDEO_BITRATE_OPTIONS as o (o.value)}
					<option value={o.value}>{o.label}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="audio-bitrate" class="mb-1 block text-xs text-gray-600">音声ビットレート</label>
			<select
				id="audio-bitrate"
				bind:value={custom.audioBitsPerSecond}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each AUDIO_BITRATE_OPTIONS as o (o.value)}
					<option value={o.value}>{o.label}</option>
				{/each}
			</select>
		</div>
		<p class="w-full text-xs text-gray-600">
			解像度は短辺の画素数です（縦長の動画でも720pは短辺720px）。元の動画より大きくはしません。
		</p>
	</fieldset>
{/if}
