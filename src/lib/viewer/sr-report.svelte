<script lang="ts">
	import type { SrDocument } from '#lib/sr.js';
	import SrField from './sr-field.svelte';
	import SrNodeView from './sr-node.svelte';

	let { reports }: { reports: SrDocument[] } = $props();
</script>

<div class="min-h-0 flex-1 overflow-y-auto">
	<div class="mx-auto w-full max-w-3xl px-4 pt-3 pb-16 md:px-6">
		{#if reports.length === 0}
			<p class="text-sm text-muted-foreground">This report has no readable content.</p>
		{/if}
		{#each reports as report, i (i)}
			<article class={i > 0 ? 'mt-10' : ''}>
				<h2 class="text-xl font-semibold">{report.title}</h2>
				{#if report.header.length}
					<dl class="mt-3">
						{#each report.header as entry, j (j)}
							<SrField label={entry.label} value={entry.value} />
						{/each}
					</dl>
				{/if}
				{#each report.content as node, j (j)}
					<SrNodeView {node} depth={0} />
				{/each}
			</article>
		{/each}
	</div>
</div>
