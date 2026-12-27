<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ResolvedPathname } from '$app/types';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';

	/** Leads from a page to the one it belongs to. */
	let { href, children }: { href: ResolvedPathname; children: Snippet } = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
<a
	{href}
	class="flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground pointer-coarse:-my-2 pointer-coarse:min-h-11"
>
	<ArrowLeftIcon class="size-4" />
	{@render children()}
</a>
