<script lang="ts">
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import { Button } from '#lib/components/ui/button/index.js';

	let {
		label = 'Reset view',
		compact = false,
		onclick
	}: {
		label?: string;
		/** In a long toolbar, the label shows only where there is space for it. */
		compact?: boolean;
		onclick: () => void;
	} = $props();
</script>

<Button variant="ghost" size="sm" title={label} class="max-sm:px-3" {onclick}>
	<RotateCcwIcon class="size-4.5 sm:size-4" /><span
		class={compact ? 'max-[90rem]:sr-only' : 'max-sm:sr-only'}
	>
		{label}
	</span>
</Button>
