<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import CheckIcon from '@lucide/svelte/icons/check';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import XIcon from '@lucide/svelte/icons/x';
	import BackLink from '#lib/components/back-link.svelte';
	import ConfirmDelete from '#lib/components/admin/confirm-delete.svelte';
	import UploadPanel from '#lib/components/admin/upload-panel.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { downloadHref } from '#lib/download.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { itemTypeText } from '#lib/item-kind.js';
	import { formatDicomDate } from '#lib/sr.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let renamingProject = $state(false);
	let editingItem: string | null = $state(null);
</script>

<svelte:head><title>{data.project.name} · Scans</title></svelte:head>

<!-- Turns a name into a field, with the buttons to save or cancel. -->
{#snippet renameFields(name: string, value: string, label: string, cancel: () => void)}
	<Input
		{name}
		{value}
		aria-label={label}
		required
		autocomplete="off"
		class="-outline-offset-2"
		{@attach (input) => input.focus()}
	/>
	<Button type="submit" size="icon" aria-label="Save" title="Save"><CheckIcon /></Button>
	<Button variant="secondary" size="icon" aria-label="Cancel" title="Cancel" onclick={cancel}>
		<XIcon />
	</Button>
{/snippet}

<BackLink href={resolve('admin/projects')}>Projects</BackLink>

<div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
	{#if renamingProject}
		<form
			method="POST"
			action="?/rename"
			class="flex max-w-160 flex-1 gap-2"
			use:enhance={() =>
				async ({ update }) => {
					await update({ reset: false });
					renamingProject = false;
				}}
		>
			{@render renameFields(
				'name',
				data.project.name,
				'Project name',
				() => (renamingProject = false)
			)}
		</form>
	{:else}
		<div class="mr-auto flex min-w-0 items-center gap-1">
			<h1 class="min-w-0 truncate text-xl font-semibold">{data.project.name}</h1>
			<Button
				variant="ghost"
				size="icon"
				aria-label="Rename project"
				title="Rename"
				onclick={() => (renamingProject = true)}
			>
				<PencilIcon />
			</Button>
		</div>

		<div class="flex gap-2 max-sm:w-full max-sm:*:flex-1">
			{#if data.items.length}
				<Button variant="soft" href={downloadHref({ project: data.project.id })} download>
					<DownloadIcon />Download
				</Button>
			{/if}
			<ConfirmDelete
				action="?/delete"
				id={data.project.id}
				title="Delete project?"
				description="All uploaded files of “{data.project
					.name}” are deleted and removed from every passcode."
				label="Delete project"
				trigger="button"
			/>
		</div>
	{/if}
</div>
{#if form?.message}
	<p class="mt-2 text-xs text-destructive" role="alert">{form.message}</p>
{/if}

<div class="mt-6">
	<UploadPanel projectId={data.project.id} />
</div>

<h2 class="mt-10 font-semibold">Items</h2>
{#if data.items.length === 0}
	<Empty.Root class="mt-3 py-16">
		<Empty.Description>Nothing uploaded yet.</Empty.Description>
	</Empty.Root>
{:else}
	<Table.Root class="mt-1">
		<Table.Header>
			<Table.Row class="hover:bg-transparent">
				<Table.Head class="pl-0">Label</Table.Head>
				<Table.Head class="max-sm:hidden">Type</Table.Head>
				<Table.Head class="max-sm:hidden">Study date</Table.Head>
				<Table.Head class="text-right max-sm:hidden">Images</Table.Head>
				<Table.Head class="pr-0"><span class="sr-only">Actions</span></Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each data.items as item (item.id)}
				{#if editingItem === item.id}
					<Table.Row class="hover:bg-transparent">
						<Table.Cell class="px-0" colspan={5}>
							<form
								method="POST"
								action="?/renameItem"
								class="flex max-w-160 gap-2"
								use:enhance={() =>
									async ({ update }) => {
										await update({ reset: false });
										editingItem = null;
									}}
							>
								<input type="hidden" name="id" value={item.id} />
								{@render renameFields(
									'label',
									item.label,
									'Item label',
									() => (editingItem = null)
								)}
							</form>
						</Table.Cell>
					</Table.Row>
				{:else}
					<Table.Row class="group">
						<Table.Cell class="w-full max-w-0 pl-0">
							<a
								class="block w-fit max-w-full truncate rounded-sm font-medium text-primary-ink underline-offset-4 hover:underline"
								href={resolve('/view/[itemId]', { itemId: item.id })}
							>
								{item.label}
							</a>
							<!-- Takes the place of the columns that a phone has no space for. -->
							<p
								class="truncate text-xs text-muted-foreground group-hover:text-foreground sm:hidden"
							>
								{[itemTypeText(item), formatDicomDate(item.studyDate)].filter(Boolean).join(' · ')}
							</p>
						</Table.Cell>
						<Table.Cell class="max-sm:hidden">{itemTypeText(item)}</Table.Cell>
						<Table.Cell class="tabular-nums max-sm:hidden">
							{formatDicomDate(item.studyDate)}
						</Table.Cell>
						<Table.Cell class="text-right tabular-nums max-sm:hidden">
							{item.instanceCount}
						</Table.Cell>
						<Table.Cell class="py-0 pr-0">
							<div class="flex justify-end">
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label="Rename {item.label}"
									title="Rename"
									onclick={() => (editingItem = item.id)}
								>
									<PencilIcon />
								</Button>
								<ConfirmDelete
									action="?/deleteItem"
									id={item.id}
									title="Delete item?"
									description="“{item.label}” is deleted and removed from every passcode."
									label="Delete {item.label}"
								/>
							</div>
						</Table.Cell>
					</Table.Row>
				{/if}
			{/each}
		</Table.Body>
	</Table.Root>
{/if}
