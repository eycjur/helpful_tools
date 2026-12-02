<script lang="ts">
	import { groupByCategory, tools } from '$lib/data/tools';
	import { base } from '$app/paths';
	import { page } from '$app/stores';
	import Icon from '@iconify/svelte';
	import { onMount, tick, untrack } from 'svelte';

	let {
		isOpen = $bindable(false),
		collapsed = $bindable(false),
		onDismiss,
		onCollapse
	}: {
		isOpen?: boolean;
		// 幅が広いときに隠しているか（幅が狭いときは isOpen で開閉する）
		collapsed?: boolean;
		onDismiss: () => void;
		onCollapse: () => void;
	} = $props();

	function dismiss() {
		isOpen = false;
		onDismiss();
	}

	let searchQuery = $state('');
	let searchInput: HTMLInputElement | undefined;

	const currentRoute = $derived($page.route.id);

	$effect(() => {
		if (isOpen) searchInput?.focus();
	});

	const filteredTools = $derived(
		tools.filter(
			(tool) =>
				tool.nameJa.toLowerCase().includes(searchQuery.toLowerCase()) ||
				tool.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
				tool.name.toLowerCase().includes(searchQuery.toLowerCase())
		)
	);

	// カテゴリごとにツールをグループ化（検索時は一致ツールのみ）
	const groupedTools = $derived(
		searchQuery.trim() ? groupByCategory(filteredTools) : groupByCategory(tools)
	);

	const isSearchActive = $derived(searchQuery.trim().length > 0);

	// 最初はカテゴリ名だけを出し、クリックで開く。検索中は一致したツールをすべて出す
	const currentCategory = $derived(
		tools.find((t) => currentRoute === `/tools/${t.name}`)?.category
	);
	// 開くカテゴリは1つだけ。事前描画の HTML でも今のカテゴリを開いておくため、初期値に入れる（$effect はブラウザでしか動かない）
	let openCategory = $state<string | undefined>(untrack(() => currentCategory));

	// ほかのカテゴリのツールへ移ったら、そのカテゴリを開く
	$effect(() => {
		if (currentCategory) openCategory = currentCategory;
	});

	function toggleCategory(name: string) {
		openCategory = openCategory === name ? undefined : name;
	}

	onMount(() => {
		function handleKeydown(event: KeyboardEvent) {
			if (event.key === 'Escape' && isOpen) {
				dismiss();
				return;
			}
			const target = event.target;
			if (!(target instanceof HTMLElement)) return;
			if (
				event.key === '/' &&
				!['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) &&
				!target.isContentEditable
			) {
				event.preventDefault();
				if (collapsed && window.matchMedia('(min-width: 64rem)').matches) {
					collapsed = false;
					tick().then(() => searchInput?.focus());
				} else if (searchInput && getComputedStyle(searchInput).visibility === 'hidden') {
					isOpen = true;
				} else {
					searchInput?.focus();
				}
			}
		}

		window.addEventListener('keydown', handleKeydown);
		return () => window.removeEventListener('keydown', handleKeydown);
	});
</script>

<!-- Overlay -->
{#if isOpen}
	<div
		class="fixed inset-0 z-40 lg:hidden"
		onclick={dismiss}
		onkeydown={(e) => ['Escape', 'Enter', ' '].includes(e.key) && dismiss()}
		role="button"
		tabindex="0"
		aria-label="サイドバーを閉じる"
	></div>
{/if}

<!-- Sidebar -->
<aside
	id="tool-sidebar"
	class="fixed top-0 left-0 z-50 h-full w-72 transform border-r border-gray-200 bg-gray-50 shadow-lg transition-[translate,width] duration-300 ease-in-out lg:static lg:translate-x-0 lg:shadow-none {isOpen
		? 'translate-x-0'
		: 'invisible -translate-x-full lg:visible'} {collapsed ? 'lg:hidden' : ''}"
>
	<div class="flex h-full flex-col">
		<!-- Header -->
		<div class="border-b border-gray-200 p-5">
			<div class="flex items-center justify-between">
				<a
					href={base || '/'}
					class="flex items-center text-xl font-bold text-blue-600 hover:text-blue-700"
					onclick={() => (isOpen = false)}
				>
					<Icon icon="mdi:tools" class="mr-2 h-7 w-7" />
					困った時のツール集
				</a>
				<button
					class="rounded p-1 text-gray-500 hover:bg-gray-200/60 hover:text-gray-700 lg:hidden"
					onclick={dismiss}
					aria-label="サイドバーを閉じる"
				>
					<Icon icon="mdi:close" class="h-6 w-6" />
				</button>
				<button
					class="hidden rounded p-1 text-gray-500 hover:bg-gray-200/60 hover:text-gray-700 lg:block"
					onclick={() => {
						collapsed = true;
						onCollapse();
					}}
					aria-label="サイドバーを隠す"
					title="サイドバーを隠す"
				>
					<Icon icon="mdi:chevron-double-left" class="h-5 w-5" />
				</button>
			</div>

			<!-- ツール検索 -->
			<div class="mt-4">
				<div class="relative">
					<div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-2">
						<Icon icon="mdi:magnify" class="h-4 w-4 text-gray-400" />
					</div>
					<input
						type="search"
						bind:this={searchInput}
						bind:value={searchQuery}
						placeholder="ツールを検索... (/ でフォーカス)"
						aria-label="ツールを検索"
						class="w-full rounded-lg border border-gray-300 bg-white py-2 pr-9 pl-9 text-sm text-gray-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
					/>
					{#if searchQuery}
						<button
							type="button"
							onclick={() => (searchQuery = '')}
							class="absolute inset-y-0 right-0 flex items-center pr-2 text-gray-400 hover:text-gray-600"
							aria-label="検索をクリア"
						>
							<Icon icon="mdi:close" class="h-4 w-4" />
						</button>
					{/if}
				</div>
				{#if isSearchActive}
					<p class="mt-1 text-[10px] text-gray-500">
						{filteredTools.length}件
					</p>
				{/if}
			</div>
		</div>

		<!-- Navigation -->
		<nav class="flex-1 overflow-y-auto p-5">
			<div class="space-y-2">
				<!-- ツール（カテゴリ別 / 検索時は一致分のみ） -->
				<div class="space-y-1">
					{#if isSearchActive && filteredTools.length === 0}
						<p class="px-1 text-xs text-gray-500">
							「{searchQuery}」に一致するツールがありません
						</p>
					{/if}
					{#each groupedTools as group, i (group.name)}
						{@const expanded = isSearchActive || openCategory === group.name}
						{@const listId = `sidebar-category-${i}`}
						<div>
							<button
								type="button"
								onclick={() => toggleCategory(group.name)}
								disabled={isSearchActive}
								aria-expanded={expanded}
								aria-controls={listId}
								class="flex w-full items-center rounded-lg px-2 py-1.5 text-left text-gray-800 transition-colors enabled:hover:bg-gray-200/60 {expanded
									? 'font-semibold'
									: 'font-medium'}"
							>
								<span class="mr-2 shrink-0 rounded-md p-1 {group.color.tile}">
									<Icon icon={group.icon} class="h-4 w-4" />
								</span>
								<span class="flex-1 truncate text-sm">
									{group.name}
								</span>
								<span class="ml-1 text-[10px] text-gray-400">{group.tools.length}</span>
								{#if !isSearchActive}
									<Icon
										icon="mdi:chevron-down"
										class="ml-1 h-4 w-4 shrink-0 text-gray-400 transition-transform {expanded
											? 'rotate-180'
											: ''}"
									/>
								{/if}
							</button>
							<div
								id={listId}
								hidden={!expanded}
								class="mt-0.5 mb-1 ml-4.5 space-y-0.5 border-l border-gray-200 pl-1.5"
							>
								{#each group.tools as tool (tool.name)}
									{@const toolPath = `${base || ''}/tools/${tool.name}`}
									<a
										href={toolPath}
										class="flex items-center rounded-md px-2 py-1.5 transition-colors {currentRoute ===
										`/tools/${tool.name}`
											? 'bg-white font-medium text-blue-700 shadow-sm ring-1 ring-gray-200'
											: 'text-gray-700 hover:bg-gray-200/60'}"
										onclick={() => (isOpen = false)}
									>
										<Icon icon={tool.icon} class="mr-2 h-4 w-4 shrink-0 {group.color.text}" />
										<span class="truncate text-sm">
											{tool.nameJa}
										</span>
									</a>
								{/each}
							</div>
						</div>
					{/each}
				</div>
			</div>
		</nav>

		<!-- Footer -->
		<div class="mt-auto flex h-14 shrink-0 items-center border-t border-gray-200 px-5">
			<a
				href="https://github.com/eycjur/helpful_tools"
				target="_blank"
				rel="noopener noreferrer"
				class="flex items-center text-gray-600 transition-colors hover:text-gray-800"
			>
				<Icon icon="mdi:github" class="mr-2 h-5 w-5" />
				<span class="text-sm">GitHub</span>
			</a>
		</div>
	</div>
</aside>
