<script lang="ts">
	import type { ClassValue } from 'svelte/elements';

	let { class: className }: { class?: ClassValue } = $props();
</script>

<footer class={['flex gap-4 text-xs text-muted-foreground', className]}>
	<a
		class="rounded-sm hover:text-foreground"
		href="https://legal.kaufmann.dev/imprint?site=scans.kaufmann.dev"
	>
		Imprint
	</a>
	<a
		class="rounded-sm hover:text-foreground"
		href="https://legal.kaufmann.dev/privacy?site=scans.kaufmann.dev"
	>
		Privacy
	</a>
</footer>
