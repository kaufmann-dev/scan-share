<script lang="ts">
	import AppHeader from '#lib/components/app-header.svelte';

	let { children } = $props();
</script>

<AppHeader role="admin" />
<main class="mx-auto w-full max-w-6xl px-4 pt-3 pb-16 md:px-6">
	{@render children()}
</main>
