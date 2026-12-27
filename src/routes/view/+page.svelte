<script lang="ts">
	import { resolve } from '$app/paths';
	import LegalLinks from '#lib/components/legal-links.svelte';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Scans</title></svelte:head>

<main class="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-3 pb-6 md:px-6">
	<Empty.Root class="flex-none py-16">
		<Empty.Description>
			{#if data.role === 'admin'}
				No scans yet. Create a project and upload files in
				<a href={resolve('admin/projects')}>Projects</a>.
			{:else}
				No scans are shared with this passcode.
			{/if}
		</Empty.Description>
	</Empty.Root>
	<LegalLinks class="mt-auto pt-10" />
</main>
