<script lang="ts">
	import '../app.css';
	import { base } from '$app/paths';
	import { page } from '$app/stores';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import Icon from '@iconify/svelte';
	import { onMount, tick } from 'svelte';

	const COLLAPSED_KEY = 'helpful_tools_sidebar_collapsed';

	let sidebarOpen = false;
	let sidebarCollapsed = false;
	let menuButton: HTMLButtonElement;
	let showSidebarButton: HTMLButtonElement;
	let mounted = false;

	onMount(() => {
		sidebarCollapsed = localStorage.getItem(COLLAPSED_KEY) === 'true';
		mounted = true;
	});

	$: if (mounted) localStorage.setItem(COLLAPSED_KEY, String(sidebarCollapsed));

	$: isTopPage = $page.route.id === '/';

	function toggleSidebar() {
		sidebarOpen = !sidebarOpen;
	}
</script>

<div class="flex h-screen">
	<!-- Sidebar（トップページでは非表示） -->
	{#if !isTopPage}
		<Sidebar
			bind:isOpen={sidebarOpen}
			bind:collapsed={sidebarCollapsed}
			onDismiss={() => menuButton?.focus()}
			onCollapse={() => tick().then(() => showSidebarButton?.focus())}
		/>
	{/if}

	<!-- Main Content -->
	<div class="flex min-w-0 flex-1 flex-col">
		<header class="border-b border-gray-200 bg-white p-4 lg:hidden">
			<nav class="flex items-center justify-between">
				{#if !isTopPage}
					<button
						bind:this={menuButton}
						on:click={toggleSidebar}
						aria-expanded={sidebarOpen}
						aria-controls="tool-sidebar"
						class="rounded p-2 text-gray-600 hover:bg-gray-100"
						aria-label="メニューを開く"
					>
						<Icon icon="mdi:menu" class="h-6 w-6" />
					</button>
				{:else}
					<span></span>
				{/if}
				<a href={base || '/'} class="font-bold text-blue-600 hover:text-blue-700"
					>困った時のツール集</a
				>
				<a
					href="https://github.com/eycjur/helpful_tools"
					target="_blank"
					rel="noopener noreferrer"
					class="text-gray-600 transition-colors hover:text-gray-800"
					aria-label="GitHub"
				>
					<Icon icon="mdi:github" class="h-6 w-6" />
				</a>
			</nav>
		</header>

		<main class="flex-1 overflow-y-auto p-4 lg:p-6">
			{#if !isTopPage && sidebarCollapsed}
				<button
					bind:this={showSidebarButton}
					on:click={() => (sidebarCollapsed = false)}
					aria-controls="tool-sidebar"
					class="mb-2 hidden rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-700 lg:inline-flex"
					title="サイドバーを表示"
					aria-label="サイドバーを表示"
				>
					<Icon icon="mdi:menu" class="h-6 w-6" />
				</button>
			{/if}
			<slot />
		</main>

		<footer
			class="flex min-h-14 items-center justify-center border-t border-gray-200 bg-white px-4 py-2"
		>
			<div class="flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-3">
				<span class="text-sm text-gray-600"
					>&copy; {new Date().getFullYear()} 困った時のツール集</span
				>
				<a
					href="{base}/terms"
					class="text-sm text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline"
					>利用規約</a
				>
			</div>
		</footer>
	</div>
</div>
