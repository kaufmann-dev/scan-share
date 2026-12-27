<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import FolderIcon from '@lucide/svelte/icons/folder';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { formatBytes } from '#lib/format.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
</script>

<svelte:head><title>Projects · Scans</title></svelte:head>

<h1 class="text-xl font-semibold">Projects</h1>
<p class="mt-1 text-xs text-muted-foreground">
	A project holds uploaded DICOM folders, STL models, photos and PDFs.
</p>

<form method="POST" action="?/create" class="mt-6 max-w-160" use:enhance>
	<Label for="project-name">New project name</Label>
	<div class="mt-2 flex gap-2">
		<Input
			id="project-name"
			name="name"
			required
			autocomplete="off"
			aria-invalid={form?.message ? 'true' : undefined}
			aria-describedby={form?.message ? 'project-error' : undefined}
		/>
		<Button type="submit"><PlusIcon />Create</Button>
	</div>
	{#if form?.message}
		<p id="project-error" class="mt-2 text-xs text-destructive" role="alert">{form.message}</p>
	{/if}
</form>

{#if data.projects.length === 0}
	<Empty.Root class="mt-6 py-16">
		<Empty.Description>No projects yet. Create one to upload files.</Empty.Description>
	</Empty.Root>
{:else}
	<ul class="mt-6 flex flex-col gap-2">
		{#each data.projects as project (project.id)}
			<li class="relative flex items-center gap-3 rounded-lg bg-card p-4 hover:tint-muted">
				<FolderIcon class="size-4 shrink-0 fill-current text-primary" aria-hidden="true" />
				<div class="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
					<a
						class="stretched-link block truncate text-sm font-medium sm:flex-1"
						href={resolve('/admin/projects/[id]', { id: project.id })}
					>
						{project.name}
					</a>
					<p class="truncate text-xs text-muted-foreground tabular-nums">
						{project.items}
						{project.items === 1 ? 'item' : 'items'} · {formatBytes(project.bytes)} · {dateFormat.format(
							project.createdAt
						)}
					</p>
				</div>
			</li>
		{/each}
	</ul>
{/if}
