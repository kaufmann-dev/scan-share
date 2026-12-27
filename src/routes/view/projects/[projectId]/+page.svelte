<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import SearchIcon from '@lucide/svelte/icons/search';
	import LegalLinks from '#lib/components/legal-links.svelte';
	import ItemTile from '#lib/components/viewer/item-tile.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { downloadHref } from '#lib/download.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as InputGroup from '#lib/components/ui/input-group/index.js';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.js';
	import * as Segmented from '#lib/components/segmented/index.js';
	import {
		FILES_KEY,
		formatStudyDate,
		isDoseReport,
		MODELS_KEY,
		matchesFilter,
		type CatalogItem,
		type CatalogProject,
		type ItemFilter
	} from '#lib/catalog.js';
	import type { PageProps, Snapshot } from './$types';

	let { data }: PageProps = $props();

	let query = $state('');
	let filter: ItemFilter = $state('all');

	export const snapshot: Snapshot<{ query: string; filter: ItemFilter }> = {
		capture: () => ({ query, filter }),
		restore: (value) => {
			query = value.query;
			filter = value.filter;
		}
	};

	onDestroy(() => {
		if (typeof window !== 'undefined') {
			void import('#lib/viewer/thumbnails.js').then((m) => m.releaseThumbnailData());
		}
	});

	const FILTERS: { value: ItemFilter; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'volumes', label: '3D volumes' },
		{ value: 'images', label: 'Images' },
		{ value: 'reports', label: 'Reports' },
		{ value: 'models', label: '3D models' },
		{ value: 'photos', label: 'Photos' },
		{ value: 'documents', label: 'Documents' }
	];

	const project = $derived(data.catalog.find((p) => p.id === page.params.projectId)!);
	const projectItems = $derived(project.studies.flatMap((s) => s.items));
	const availableFilters = $derived(
		FILTERS.filter((f) => f.value === 'all' || projectItems.some((i) => matchesFilter(i, f.value)))
	);
	const activeFilter = $derived(availableFilters.some((f) => f.value === filter) ? filter : 'all');

	const studies = $derived.by(() => {
		const words = query.toLowerCase().split(/\s+/).filter(Boolean);
		return project.studies
			.map((study) => {
				const studyText = [study.description, formatStudyDate(study.date), study.date]
					.join(' ')
					.toLowerCase();
				const items = study.items.filter((item) => {
					if (!matchesFilter(item, activeFilter)) return false;
					const text = `${studyText} ${item.label} ${item.modality ?? ''}`.toLowerCase();
					return words.every((w) => text.includes(w));
				});
				return {
					...study,
					tiles: items.filter((i) => i.kind !== 'sr'),
					reports: items.filter((i) => i.kind === 'sr' && !isDoseReport(i)),
					doseReports: items.filter(isDoseReport)
				};
			})
			.filter((s) => s.tiles.length + s.reports.length + s.doseReports.length > 0);
	});

	function summary(p: CatalogProject): string {
		const visits = p.studies.filter((s) => s.key !== MODELS_KEY && s.key !== FILES_KEY).length;
		const dates = p.studies.map((s) => s.date).filter((d): d is string => Boolean(d));
		const range = dates.length
			? [formatStudyDate(dates.at(-1)!), formatStudyDate(dates[0])]
					.filter((d, i, all) => all.indexOf(d) === i)
					.join(' – ')
			: '';
		return [visits ? `${visits} ${visits === 1 ? 'visit' : 'visits'}` : null, range]
			.filter(Boolean)
			.join(' · ');
	}

	function itemHref(item: CatalogItem) {
		return resolve('/view/[itemId]', { itemId: item.id });
	}
</script>

<svelte:head><title>{project.name} · Scans</title></svelte:head>

{#snippet reportCard(report: CatalogItem, label: string)}
	<li
		class="relative col-span-2 flex min-h-11 items-center gap-2 rounded-lg bg-card pl-4 hover:tint-muted @2xl:col-span-1"
	>
		<FileTextIcon class="size-4 shrink-0 text-primary" aria-hidden="true" />
		<a href={itemHref(report)} title={label} class="stretched-link truncate text-sm font-medium">
			{label}
		</a>
		{#if data.canDownload}
			<Button
				variant="ghost"
				size="icon-sm"
				class="relative mr-1.5 ml-auto pointer-coarse:mr-0"
				href={downloadHref({ item: report.id })}
				download
				aria-label="Download {label}"
				title="Download"
			>
				<DownloadIcon />
			</Button>
		{/if}
	</li>
{/snippet}

<div class="mx-auto flex w-full max-w-6xl flex-1 px-4 md:px-6">
	{#if data.catalog.length > 1}
		<nav
			class="sticky top-16 mr-6 -ml-3 hidden max-h-[calc(100dvh-4rem)] w-64 shrink-0 self-start overflow-y-auto pt-3 pb-6 md:block"
			aria-label="Projects"
		>
			<h2 class="px-3 pb-2 text-xs font-semibold text-muted-foreground">Projects</h2>
			<ul class="flex flex-col gap-1">
				{#each data.catalog as p (p.id)}
					{@const current = p.id === project.id}
					<li>
						<a
							href={resolve('/view/projects/[projectId]', { projectId: p.id })}
							aria-current={current ? 'page' : undefined}
							class={[
								'block rounded-md px-3 py-2 -outline-offset-2 hover:bg-muted',
								current && 'bg-muted'
							]}
						>
							<span class={['block truncate text-sm', current ? 'font-semibold' : 'font-medium']}>
								{p.name}
							</span>
							<span
								class={[
									'block truncate text-xs',
									current ? 'text-foreground' : 'text-muted-foreground'
								]}
							>
								{summary(p)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	{/if}

	<main class="@container flex min-w-0 flex-1 flex-col pt-3 pb-6">
		{#if data.catalog.length > 1}
			<label class="mb-3 block md:hidden">
				<span class="sr-only">Project</span>
				<NativeSelect
					class="w-full"
					value={project.id}
					onchange={(e) =>
						goto(resolve('/view/projects/[projectId]', { projectId: e.currentTarget.value }), {
							reset: false
						})}
				>
					{#each data.catalog as p (p.id)}
						<NativeSelectOption value={p.id}>{p.name}</NativeSelectOption>
					{/each}
				</NativeSelect>
			</label>
		{/if}

		<div class="flex flex-wrap items-center gap-x-4 gap-y-3">
			<div class="mr-auto min-w-0">
				<!-- On phones, the select above shows the name. -->
				<h1 class={['text-xl font-semibold', data.catalog.length > 1 && 'max-md:sr-only']}>
					{project.name}
				</h1>
				<p class="mt-1 text-xs text-muted-foreground">{summary(project)}</p>
			</div>
			{#if data.canDownload}
				<Button
					variant="soft"
					class="max-sm:w-full"
					href={downloadHref({ project: project.id })}
					download
				>
					<DownloadIcon />Download all
				</Button>
			{/if}
		</div>

		<div class="mt-6 flex flex-wrap items-center gap-2">
			<InputGroup.Root class="rounded-full sm:w-80">
				<InputGroup.Addon class="pl-3.5"><SearchIcon aria-hidden="true" /></InputGroup.Addon>
				<InputGroup.Input
					type="search"
					bind:value={query}
					placeholder="Search by date, body part or name"
					aria-label="Search scans"
				/>
			</InputGroup.Root>
			{#if availableFilters.length > 2}
				<!-- One row: on phones it scrolls to the edges of the screen. -->
				<div
					class="-mx-4 max-w-[calc(100%+2rem)] [scrollbar-width:none] overflow-x-auto px-4 sm:-m-1 sm:p-1"
				>
					<Segmented.Root
						value={activeFilter}
						onValueChange={(value) => (filter = value as ItemFilter)}
						aria-label="Show"
					>
						{#each availableFilters as f (f.value)}
							<Segmented.Item value={f.value}>{f.label}</Segmented.Item>
						{/each}
					</Segmented.Root>
				</div>
			{/if}
		</div>

		{#if studies.length === 0}
			<Empty.Root class="mt-6 flex-none py-16">
				<Empty.Description>Nothing matches your search.</Empty.Description>
				<Button
					variant="secondary"
					onclick={() => {
						query = '';
						filter = 'all';
					}}
				>
					Show everything
				</Button>
			</Empty.Root>
		{/if}

		{#each studies as study, index (study.key)}
			{@const title = formatStudyDate(study.date) || study.description || 'Study'}
			<section class={index === 0 ? 'mt-6' : 'mt-10'} aria-labelledby="study-{study.key}">
				<div class="flex min-h-8 items-center gap-3">
					<div class="flex min-w-0 flex-wrap items-baseline gap-x-3">
						<h2 id="study-{study.key}" class="font-semibold">{title}</h2>
						{#if study.date && study.description}
							<span class="text-xs text-muted-foreground">{study.description}</span>
						{/if}
					</div>
					{#if data.canDownload}
						<Button
							variant="ghost"
							size="icon-sm"
							class="ml-auto"
							href={downloadHref({ project: project.id, study: study.key })}
							download
							aria-label="Download {title}"
							title="Download"
						>
							<DownloadIcon />
						</Button>
					{/if}
				</div>

				{#if study.tiles.length}
					<ul class="mt-3 grid grid-cols-2 gap-3 @2xl:grid-cols-3 @min-[51rem]:grid-cols-4">
						{#each study.tiles as item (item.id)}
							<ItemTile
								{item}
								storeThumbnails={data.role === 'admin'}
								download={data.canDownload}
							/>
						{/each}
					</ul>
				{/if}

				{#if study.reports.length || study.doseReports.length}
					<ul class="mt-3 grid grid-cols-2 gap-3 @2xl:grid-cols-3 @min-[51rem]:grid-cols-4">
						{#each study.reports as report (report.id)}
							{@render reportCard(
								report,
								report.label === 'Report' ? 'Radiology report' : report.label
							)}
						{/each}
						{#each study.doseReports as report, i (report.id)}
							{@render reportCard(
								report,
								`Dose report${study.doseReports.length > 1 ? ` ${i + 1}` : ''}`
							)}
						{/each}
					</ul>
				{/if}
			</section>
		{/each}

		<LegalLinks class="mt-auto pt-10" />
	</main>
</div>
