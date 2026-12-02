<script lang="ts">
	import { categories, groupByCategory, tools } from '$lib/data/tools';
	import { base } from '$app/paths';
	import Icon from '@iconify/svelte';
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';

	let searchQuery = $state('');
	let searchInput: HTMLInputElement;

	// 検索フィルタリング機能
	const filteredTools = $derived(
		tools.filter(
			(tool) =>
				tool.nameJa.toLowerCase().includes(searchQuery.toLowerCase()) ||
				tool.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
				tool.name.toLowerCase().includes(searchQuery.toLowerCase())
		)
	);

	// カテゴリごとにツールをグループ化
	const groupedTools = $derived(searchQuery ? null : groupByCategory(tools));

	// 最初はカテゴリだけを出し、クリックで中のツールを開く（開くのは1つだけ）
	let openCategory = $state<string>();

	function toggleCategory(name: string) {
		openCategory = openCategory === name ? undefined : name;
	}

	// 開いたカテゴリのツールは、そのカードの行の直後に横幅いっぱいで出す。
	// 行の終わりを求めるため、カードの格子（md で2段、xl で3段）と同じ条件で段数を調べる
	const isMd = new MediaQuery('min-width: 48rem');
	const isXl = new MediaQuery('min-width: 80rem');
	const columns = $derived(isXl.current ? 3 : isMd.current ? 2 : 1);
	const panelAfter = $derived.by(() => {
		const open = groupedTools?.findIndex((g) => g.name === openCategory) ?? -1;
		if (!groupedTools || open < 0) return -1;
		return Math.min(Math.floor(open / columns) * columns + columns - 1, groupedTools.length - 1);
	});
	const openGroup = $derived(groupedTools?.find((g) => g.name === openCategory));

	const categoryColor = (name: string) => categories.find((c) => c.name === name)?.color.text;

	onMount(() => {
		function handleKeydown(event: KeyboardEvent) {
			// '/'キーが押されたとき、検索入力にフォーカスしてデフォルトの動作を防ぐ
			if (event.key === '/' && event.target !== searchInput) {
				event.preventDefault();
				searchInput?.focus();
			}
		}

		window.addEventListener('keydown', handleKeydown);

		return () => {
			window.removeEventListener('keydown', handleKeydown);
		};
	});
</script>

<svelte:head>
	<title>困った時のツール集</title>
	<meta
		name="description"
		content="テキストや画像の変換、PDFの編集など、ブラウザで使える便利ツールの一覧です。"
	/>
</svelte:head>

<section class="mx-auto max-w-7xl">
	<!-- タイトル・検索・説明切替は元の幅感 -->
	<div class="mx-auto max-w-3xl">
		<h1 class="mb-4 text-center text-2xl font-bold">困った時のツール集</h1>

		<!-- 検索窓 -->
		<div class="mb-4">
			<div class="relative">
				<div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-2.5">
					<Icon icon="mdi:magnify" class="h-4 w-4 text-gray-400" />
				</div>
				<input
					type="text"
					bind:this={searchInput}
					bind:value={searchQuery}
					placeholder="ツールを検索... (/ でフォーカス)"
					class="w-full rounded-lg border border-gray-300 bg-white py-2 pr-3 pl-9 text-sm text-gray-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
				/>
				{#if searchQuery}
					<button
						type="button"
						onclick={() => (searchQuery = '')}
						class="absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400 hover:text-gray-600"
						aria-label="検索をクリア"
					>
						<Icon icon="mdi:close" class="h-4 w-4" />
					</button>
				{/if}
			</div>

			{#if searchQuery}
				<p class="mt-1 text-xs text-gray-600">{filteredTools.length}件のツールが見つかりました</p>
			{/if}
		</div>
	</div>

	<!-- ツール一覧 -->
	{#if searchQuery}
		<!-- 検索結果表示 -->
		{#if filteredTools.length > 0}
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
				{#each filteredTools as tool (tool.name)}
					<a
						href="{base}/tools/{tool.name}"
						class="block rounded-lg border border-gray-200 bg-white p-3 shadow-sm transition-shadow duration-200 hover:border-blue-300 hover:shadow-md"
					>
						<div class="mb-1.5 flex items-center">
							<Icon icon={tool.icon} class="mr-2 h-5 w-5 shrink-0 {categoryColor(tool.category)}" />
							<h2 class="text-base font-semibold text-gray-900">{tool.nameJa}</h2>
						</div>
						<p class="text-sm text-gray-600">{tool.description}</p>
					</a>
				{/each}
			</div>
		{:else}
			<!-- 検索結果が0件の場合 -->
			<div class="py-8 text-center">
				<Icon icon="mdi:magnify" class="mx-auto mb-3 h-10 w-10 text-gray-400" />
				<h3 class="mb-1.5 text-base font-medium text-gray-900">該当するツールが見つかりません</h3>
				<p class="text-sm text-gray-500">
					「{searchQuery}」に一致するツールがありません。<br />
					検索キーワードを変更してお試しください。
				</p>
				<button
					type="button"
					onclick={() => (searchQuery = '')}
					class="mt-3 inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:outline-none"
				>
					<Icon icon="mdi:refresh" class="mr-1.5 h-4 w-4" />
					全てのツールを表示
				</button>
			</div>
		{/if}
	{:else}
		<!-- カテゴリ別表示 -->
		{#if groupedTools}
			<div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
				{#each groupedTools as group, i (group.name)}
					{@const expanded = openCategory === group.name}
					<section
						class="rounded-lg border bg-white shadow-sm transition-colors {expanded
							? 'border-blue-300 ring-1 ring-blue-200'
							: 'border-gray-200'}"
					>
						<h2>
							<button
								type="button"
								onclick={() => toggleCategory(group.name)}
								aria-expanded={expanded}
								aria-controls={expanded ? 'home-category-panel' : undefined}
								class="flex h-full w-full items-center gap-3 rounded-lg p-3 text-left transition-colors hover:bg-gray-50"
							>
								<span class="shrink-0 rounded-md p-1.5 {group.color.tile}">
									<Icon icon={group.icon} class="h-5 w-5" />
								</span>
								<span class="min-w-0 flex-1">
									<span class="flex items-baseline gap-2">
										<span class="text-base font-semibold text-gray-900">{group.name}</span>
										<span class="text-xs text-gray-400">{group.tools.length}</span>
									</span>
									<span class="block truncate text-xs text-gray-500">
										{group.tools.map((t) => t.nameJa).join('、')}
									</span>
								</span>
								<Icon
									icon="mdi:chevron-down"
									class="h-5 w-5 shrink-0 text-gray-400 transition-transform {expanded
										? 'rotate-180'
										: ''}"
								/>
							</button>
						</h2>
					</section>
					{#if i === panelAfter && openGroup}
						<div
							id="home-category-panel"
							role="region"
							aria-label={openGroup.name}
							class="col-span-full grid grid-cols-1 gap-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3 sm:grid-cols-2 lg:grid-cols-3"
						>
							{#each openGroup.tools as tool (tool.name)}
								<a
									href="{base}/tools/{tool.name}"
									class="block rounded-lg border border-gray-200 bg-white p-3 transition-shadow duration-200 hover:border-blue-300 hover:shadow-md"
								>
									<div class="mb-1 flex items-center">
										<Icon icon={tool.icon} class="mr-2 h-5 w-5 shrink-0 {openGroup.color.text}" />
										<h3 class="text-sm font-medium text-gray-900">{tool.nameJa}</h3>
									</div>
									<p class="text-xs text-gray-600">{tool.description}</p>
								</a>
							{/each}
						</div>
					{/if}
				{/each}
			</div>
		{/if}
	{/if}
</section>
