<script lang="ts">
	import { enhance } from '$app/forms';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { buttonVariants } from '#lib/components/ui/button/index.js';

	let {
		action,
		id,
		title,
		description,
		label,
		trigger = 'icon'
	}: {
		action: string;
		id: string;
		title: string;
		description: string;
		label: string;
		/** An icon in rows, where every one has it, or a button for the thing a page is about. */
		trigger?: 'icon' | 'button';
	} = $props();

	let open = $state(false);
</script>

<AlertDialog.Root bind:open>
	<AlertDialog.Trigger
		class={buttonVariants(
			trigger === 'icon' ? { variant: 'ghost', size: 'icon-sm' } : { variant: 'destructive' }
		)}
		aria-label={label}
		title={trigger === 'icon' ? 'Delete' : undefined}
	>
		<Trash2Icon />{#if trigger === 'button'}Delete{/if}
	</AlertDialog.Trigger>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>{title}</AlertDialog.Title>
			<AlertDialog.Description>{description}</AlertDialog.Description>
		</AlertDialog.Header>
		<form
			method="POST"
			{action}
			use:enhance={() =>
				async ({ update }) => {
					open = false;
					await update();
				}}
		>
			<input type="hidden" name="id" value={id} />
			<AlertDialog.Footer>
				<AlertDialog.Cancel type="button">Cancel</AlertDialog.Cancel>
				<AlertDialog.Action type="submit" variant="destructive-final">Delete</AlertDialog.Action>
			</AlertDialog.Footer>
		</form>
	</AlertDialog.Content>
</AlertDialog.Root>
