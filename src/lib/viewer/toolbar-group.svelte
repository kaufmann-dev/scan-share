<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';

	/** Tools that belong together. A short line sets the group apart from the one before it. */
	let { class: className, children }: { class?: ClassValue; children: Snippet } = $props();
</script>

<div
	class={[
		'relative flex flex-wrap items-center gap-2 before:absolute before:-left-2.5 before:h-5 before:w-px before:bg-border',
		className
	]}
>
	{@render children()}
</div>
