<script lang="ts">
	import { page } from '$app/state';
	import AppHeader from '#lib/components/app-header.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<!-- An open item fills the screen and has a header of its own, to leave more space for the image. -->
<div class={['flex flex-col', page.data.item ? 'h-dvh' : 'min-h-dvh']}>
	{#if !page.data.item}
		<AppHeader role={data.role} accessUntil={data.accessUntil} />
	{/if}
	{@render children()}
</div>
