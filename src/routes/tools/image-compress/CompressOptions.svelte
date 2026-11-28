<script lang="ts">
	import {
		customFrom,
		LEVEL_KEYS,
		LEVELS,
		type ImageCompressSettings,
		type LevelKey,
		type OutputFormat
	} from './levels';

	let {
		level = $bindable(),
		custom = $bindable()
	}: { level: LevelKey | 'custom'; custom: ImageCompressSettings } = $props();

	/** カスタムを開いたときは、直前に選んでいたレベルの設定を初期値にする */
	function selectLevel(next: LevelKey | 'custom') {
		if (next === 'custom' && level !== 'custom') custom = customFrom(level);
		level = next;
	}

	const LONG_EDGE_OPTIONS: { value: number | null; label: string }[] = [
		{ value: null, label: '縮小しない' },
		{ value: 3840, label: '3840px（4K）' },
		{ value: 2560, label: '2560px' },
		{ value: 1920, label: '1920px（フルHD）' },
		{ value: 1280, label: '1280px' },
		{ value: 1024, label: '1024px' },
		{ value: 800, label: '800px' },
		{ value: 640, label: '640px' }
	];
	const QUALITY_OPTIONS = [
		{ value: 0.3, label: '0.3（最大圧縮）' },
		{ value: 0.45, label: '0.45' },
		{ value: 0.6, label: '0.6' },
		{ value: 0.75, label: '0.75' },
		{ value: 0.85, label: '0.85' },
		{ value: 0.92, label: '0.92（高画質）' }
	];
	const FORMAT_OPTIONS: { value: OutputFormat; label: string }[] = [
		{ value: 'original', label: '元の形式のまま' },
		{ value: 'jpeg', label: 'JPEG（写真向け・透過は白になる）' },
		{ value: 'webp', label: 'WebP（JPEGより小さくなりやすい）' }
	];
</script>

<fieldset class="space-y-1">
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
	<div class="mt-3 flex flex-wrap gap-4 rounded border border-gray-200 bg-gray-50 p-3">
		<div>
			<label for="max-long-edge" class="mb-1 block text-xs text-gray-600">長辺の上限</label>
			<select
				id="max-long-edge"
				bind:value={custom.maxLongEdge}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each LONG_EDGE_OPTIONS as o (o.value)}
					<option value={o.value}>{o.label}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="image-quality" class="mb-1 block text-xs text-gray-600">品質（JPEG/WebP）</label>
			<select
				id="image-quality"
				bind:value={custom.quality}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each QUALITY_OPTIONS as o (o.value)}
					<option value={o.value}>{o.label}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="output-format" class="mb-1 block text-xs text-gray-600">出力形式</label>
			<select
				id="output-format"
				bind:value={custom.format}
				class="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
			>
				{#each FORMAT_OPTIONS as o (o.value)}
					<option value={o.value}>{o.label}</option>
				{/each}
			</select>
		</div>
	</div>
{/if}
<p class="mt-2 text-xs text-gray-600">
	PNGは可逆形式のため品質は効かず、縮小した場合だけ小さくなります。PNGの写真はJPEGかWebPにすると大きく減ります。圧縮した画像からはEXIF（撮影日時・位置情報など）が削除されますが、小さくならず元のまま返した画像には残ります。
</p>
