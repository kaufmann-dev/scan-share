<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { toast } from 'svelte-sonner';
	import ConfirmDelete from '#lib/components/admin/confirm-delete.svelte';
	import PasscodeForm from '#lib/components/admin/passcode-form.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let open = $state(false);
	let editingId: string | null = $state(null);
	const editing = $derived(data.passcodes.find((p) => p.id === editingId) ?? null);

	const dateFormat = new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	function edit(id: string | null) {
		editingId = id;
		open = true;
	}

	function details({ itemIds, allowDownload }: (typeof data.passcodes)[number]): string {
		const items = `${itemIds.length} ${itemIds.length === 1 ? 'item' : 'items'}`;
		return ` · ${items}${allowDownload ? ' · Downloads allowed' : ''}`;
	}

	async function copy(text: string, what: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(`${what} copied`);
		} catch {
			toast.error('Copying is not available in this browser.');
		}
	}
</script>

<svelte:head><title>Passcodes · Scans</title></svelte:head>

<div class="flex flex-wrap items-center gap-x-4 gap-y-3">
	<div class="mr-auto">
		<h1 class="text-xl font-semibold">Passcodes</h1>
		<p class="mt-1 text-xs text-muted-foreground">
			Each passcode opens only the items you select, until it expires.
		</p>
	</div>
	<div class="flex gap-2 max-sm:w-full max-sm:*:flex-1">
		<Button variant="soft" onclick={() => copy(`${location.origin}/`, 'Link')}>
			<CopyIcon />Copy site link
		</Button>
		<Button onclick={() => edit(null)}><PlusIcon />New passcode</Button>
	</div>
</div>

{#if data.passcodes.length === 0}
	<Empty.Root class="mt-6 py-16">
		<Empty.Description>No passcodes yet. Create one to share selected scans.</Empty.Description>
	</Empty.Root>
{:else}
	<ul class="mt-6 flex flex-col gap-2">
		{#each data.passcodes as passcode (passcode.id)}
			<li
				class="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-card py-3 pr-2 pl-4 sm:flex-nowrap"
			>
				<div class="min-w-0 flex-1">
					<div class="flex items-center gap-2">
						<h2 class="truncate text-sm font-medium">{passcode.label}</h2>
						{#if passcode.expired}<Badge variant="secondary">Expired</Badge>{/if}
					</div>
					<p class="truncate text-xs text-muted-foreground tabular-nums">
						{passcode.expired ? '' : 'Expires '}{dateFormat.format(passcode.expiresAt)}<span
							class="max-sm:hidden"
						>
							{details(passcode)}
						</span>
					</p>
				</div>
				<!-- On phones, the code gets a line of its own below. -->
				<div class="flex items-center gap-1 max-sm:order-1 max-sm:w-full">
					<code class="font-mono text-sm tracking-widest">{passcode.code}</code>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Copy code for {passcode.label}"
						title="Copy code"
						onclick={() => copy(passcode.code, 'Code')}
					>
						<CopyIcon />
					</Button>
				</div>
				<div class="flex">
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Edit {passcode.label}"
						title="Edit"
						onclick={() => edit(passcode.id)}
					>
						<PencilIcon />
					</Button>
					<ConfirmDelete
						action="?/delete"
						id={passcode.id}
						title="Delete passcode?"
						description="“{passcode.label}” stops working immediately, including for anyone signed in with it."
						label="Delete {passcode.label}"
					/>
				</div>
			</li>
		{/each}
	</ul>
{/if}

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-160">
		<Dialog.Title>{editing ? 'Edit passcode' : 'New passcode'}</Dialog.Title>
		{#key editingId}
			<PasscodeForm
				catalog={data.catalog}
				passcode={editing}
				onCancel={() => (open = false)}
				onSaved={() => (open = false)}
			/>
		{/key}
	</Dialog.Content>
</Dialog.Root>
