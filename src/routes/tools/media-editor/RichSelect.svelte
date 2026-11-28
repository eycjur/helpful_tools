<script lang="ts">
	/**
	 * 選択肢の下に補足を出せるプルダウン。ネイティブの <select> を appearance: base-select で使い、
	 * 開いたリストには補足を出し、選んだ後の表示（<selectedcontent>）では補足を隠す。
	 * 対応していないブラウザでは通常のプルダウンになり、「強（中＋合間の雑音除去）」のように1行で出る
	 */
	type Option = { value: string; label: string; description?: string; disabled?: boolean };

	let {
		id,
		value,
		options,
		disabled = false,
		onchange
	}: {
		id?: string;
		value: string;
		options: Option[];
		disabled?: boolean;
		onchange: (value: string) => void;
	} = $props();
</script>

<select
	{id}
	{value}
	{disabled}
	onchange={(e) => onchange((e.currentTarget as HTMLSelectElement).value)}
	class="rich-select rounded border border-gray-300 bg-white px-1 py-0.5"
>
	<button><selectedcontent></selectedcontent></button>
	{#each options as option (option.value)}
		<option value={option.value} disabled={option.disabled}>
			<span class="rich-label">{option.label}</span>
			{#if option.description}
				<!-- 括弧は対応ブラウザでは見せず、非対応で1行になったときの区切りにする -->
				<span class="rich-description"
					><span class="sr-only">（</span>{option.description}<span class="sr-only">）</span></span
				>
			{/if}
		</option>
	{/each}
</select>

<style>
	@supports (appearance: base-select) {
		.rich-select,
		.rich-select::picker(select) {
			appearance: base-select;
		}

		.rich-select {
			display: inline-flex;
			align-items: center;
			gap: 0.25rem;
			cursor: pointer;
		}

		.rich-select::picker(select) {
			margin-top: 2px;
			padding: 0.25rem;
			border: 1px solid #d1d5db;
			border-radius: 0.375rem;
			background: #fff;
			box-shadow: 0 8px 20px -6px rgb(0 0 0 / 0.25);
		}

		.rich-select option {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			padding: 0.25rem 0.5rem;
			border-radius: 0.25rem;
		}

		.rich-select option::checkmark {
			display: none;
		}

		.rich-select option:hover {
			background: #f3f4f6;
		}

		/* 開いたリストで選択中が分かるよう、背景色と太字の両方で示す */
		.rich-select option:checked {
			background: #dbeafe;
		}

		.rich-select option:checked .rich-label {
			font-weight: 600;
		}

		.rich-description {
			font-size: 0.75rem;
			line-height: 1rem;
			color: #4b5563;
		}

		/* 選んだ後の表示では補足を出さない */
		.rich-select :global(selectedcontent .rich-description) {
			display: none;
		}
	}
</style>
