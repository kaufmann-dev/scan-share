<script lang="ts">
	import { resolve } from '$app/paths';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import SignOutButton from '#lib/components/sign-out-button.svelte';
	import ThemeToggle from '#lib/components/theme-toggle.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { downloadHref } from '#lib/download.js';
	import { itemTypeText } from '#lib/item-kind.js';
	import { formatDicomDate } from '#lib/sr.js';
	import DicomStackViewer from '#lib/viewer/dicom-stack-viewer.svelte';
	import DicomVolumeViewer from '#lib/viewer/dicom-volume-viewer.svelte';
	import PdfViewer from '#lib/viewer/pdf-viewer.svelte';
	import PhotoViewer from '#lib/viewer/photo-viewer.svelte';
	import SrReport from '#lib/viewer/sr-report.svelte';
	import StlViewer from '#lib/viewer/stl-viewer.svelte';
	import { webglAvailable } from '#lib/viewer/webgl.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const item = $derived(data.item);
	const study = $derived(
		[formatDicomDate(item.studyDate), item.studyDescription].filter(Boolean).join(' · ')
	);
	// Volume viewports need WebGL; the stack viewer falls back to CPU rendering.
	const webgl = webglAvailable();
</script>

<svelte:head><title>{item.label} · Scans</title></svelte:head>

<header class="flex shrink-0 items-center gap-2 bg-background px-4 py-3 md:px-6">
	<Button
		variant="ghost"
		size="icon"
		class="-ml-2.5"
		href={resolve('/view/projects/[projectId]', { projectId: item.projectId })}
		aria-label="Back to all scans"
		title="Back to all scans"
	>
		<ArrowLeftIcon />
	</Button>
	<div class="mr-auto min-w-0">
		<h1 class="truncate text-sm font-semibold">{item.label}</h1>
		<p class="truncate text-xs text-muted-foreground">
			{[itemTypeText(item), study].filter(Boolean).join(' · ')}
		</p>
	</div>
	{#if data.canDownload}
		<Button variant="soft" class="max-sm:px-3" href={downloadHref({ item: item.id })} download>
			<DownloadIcon class="size-4.5 sm:size-4" /><span class="max-sm:sr-only">Download</span>
		</Button>
	{/if}
	<!-- Phones need the space for the name; both are on the overview, one step back. -->
	<div class="flex gap-2 max-sm:hidden">
		<ThemeToggle />
		<SignOutButton role={data.role} />
	</div>
</header>

{#key item.id}
	{#if item.kind === 'stl'}
		<StlViewer instanceId={data.instances[0].id} />
	{:else if item.kind === 'sr'}
		<SrReport reports={data.reports} />
	{:else if item.kind === 'photo'}
		<PhotoViewer instanceId={data.instances[0].id} />
	{:else if item.kind === 'pdf'}
		<PdfViewer instanceId={data.instances[0].id} />
	{:else if item.volume && webgl}
		<DicomVolumeViewer itemId={item.id} instances={data.instances} modality={item.modality} />
	{:else}
		{#if item.volume}
			<p class="shrink-0 px-4 pb-2 text-xs text-muted-foreground md:px-6" role="status">
				This browser cannot display 3D views right now, so only the slices are shown. Turn on
				hardware acceleration or restart the browser, then reload the page.
			</p>
		{/if}
		<DicomStackViewer instances={data.instances} modality={item.modality} />
	{/if}
{/key}
