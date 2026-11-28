<script lang="ts" generics="K extends string">
	let {
		levels,
		level = $bindable(),
		onCustom,
		disabled = false
	}: {
		levels: Record<K, { label: string; note: string }>;
		level: K | 'custom';
		/** カスタムを開いたとき、直前に選んでいたレベルを初期値にするために呼ぶ */
		onCustom: (from: K) => void;
		disabled?: boolean;
	} = $props();

	const keys = $derived([...(Object.keys(levels) as K[]), 'custom' as const]);

	function select(next: K | 'custom') {
		if (next === 'custom' && level !== 'custom') onCustom(level);
		level = next;
	}
</script>

<fieldset class="space-y-1" {disabled}>
	<legend class="mb-1 text-sm font-medium">圧縮レベル</legend>
	{#each keys as key (key)}
		<label class="flex flex-wrap items-baseline gap-x-2 text-sm">
			<input type="radio" name="level" checked={level === key} onchange={() => select(key)} />
			<span>{key === 'custom' ? 'カスタム' : levels[key].label}</span>
			<span class="text-xs text-gray-600"
				>{key === 'custom' ? '項目ごとに調整' : levels[key].note}</span
			>
		</label>
	{/each}
</fieldset>
