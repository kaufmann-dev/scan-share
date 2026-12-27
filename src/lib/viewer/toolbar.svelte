<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Holds `ToolbarGroup`s. */
	let { label, children }: { label: string; children: Snippet } = $props();
</script>

<!-- The clip hides the line before a group that starts a row, but keeps focus outlines. -->
<div class="shrink-0 px-4 pb-2 md:px-6">
	<div
		class="flex flex-wrap items-center gap-x-5 gap-y-2 [clip-path:inset(-4px)]"
		role="toolbar"
		aria-label={label}
	>
		{@render children()}
	</div>
</div>
