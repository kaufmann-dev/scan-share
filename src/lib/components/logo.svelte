<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import { cn } from '#lib/utils.js';

	let { class: className }: { class?: string } = $props();
</script>

<!-- A mask, so that the logo follows the theme chosen in the app and not only the system's. -->
<span
	aria-hidden="true"
	class={cn('block shrink-0 bg-primary', className)}
	style:mask={`url("${favicon}") center / contain no-repeat`}
></span>
