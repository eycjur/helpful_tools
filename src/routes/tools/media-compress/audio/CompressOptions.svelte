<script lang="ts">
	import LevelPicker from '../LevelPicker.svelte';
	import {
		BITRATES,
		customFrom,
		LEVELS,
		SAMPLE_RATES,
		type AudioCompressSettings,
		type LevelKey
	} from './levels';

	let {
		level = $bindable(),
		custom = $bindable(),
		disabled = false
	}: { level: LevelKey | 'custom'; custom: AudioCompressSettings; disabled?: boolean } = $props();

	const FORMAT_OPTIONS = [
		{ value: 'mp3', label: 'MP3（最も互換性が高い）' },
		{ value: 'aac', label: 'AAC / M4A（同じビットレートならMP3より高音質）' },
		{ value: 'opus', label: 'Opus（低ビットレートでも高音質。再生できる機器はMP3より少ない）' }
	];
	const SAMPLE_RATE_OPTIONS: { value: number | null; label: string }[] = [
		{ value: null, label: '元のまま' },
		...SAMPLE_RATES.map((v) => ({ value: v, label: `${v / 1000} kHz` }))
	];
	// Opus は 48 kHz しか使えない
	const sampleRateOptions = $derived(
		custom.format === 'opus'
			? SAMPLE_RATE_OPTIONS.filter((o) => o.value === null || o.value === 48000)
			: SAMPLE_RATE_OPTIONS
	);
</script>

<LevelPicker
	levels={LEVELS}
	bind:level
	onCustom={(from) => (custom = customFrom(from))}
	{disabled}
/>

{#if level === 'custom'}
	<fieldset
		{disabled}
		class="mt-3 flex flex-wrap items-end gap-4 rounded border border-gray-200 bg-gray-50 p-3"
	>
		<div>
			<label for="audio-format" class="mb-1 block text-xs text-gray-600">出力形式</label>
			<select
				id="audio-format"
				bind:value={custom.format}
				onchange={() => {
					if (custom.format === 'opus' && custom.sampleRate !== 48000) custom.sampleRate = null;
				}}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each FORMAT_OPTIONS as o (o.value)}
					<option value={o.value}>{o.label}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="audio-bitrate" class="mb-1 block text-xs text-gray-600">ビットレート</label>
			<select
				id="audio-bitrate"
				bind:value={custom.bitrateKbps}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each BITRATES as v (v)}
					<option value={v}>{v} kbps</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="audio-sample-rate" class="mb-1 block text-xs text-gray-600">サンプルレート</label>
			<select
				id="audio-sample-rate"
				bind:value={custom.sampleRate}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each sampleRateOptions as o (o.value)}
					<option value={o.value}>{o.label}</option>
				{/each}
			</select>
		</div>
		<label class="flex items-center gap-2 pb-1 text-sm">
			<input type="checkbox" bind:checked={custom.mono} />モノラルにする
		</label>
	</fieldset>
{/if}
<p class="mt-2 text-xs text-gray-600">
	タイトル・アーティスト等のタグは引き継ぎ、カバー画像は含めません。
</p>
