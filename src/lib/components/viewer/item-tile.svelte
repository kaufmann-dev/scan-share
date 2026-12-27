<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { resolve } from '$app/paths';
	import BoxIcon from '@lucide/svelte/icons/box';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import ImageIcon from '@lucide/svelte/icons/image';
	import ImageOffIcon from '@lucide/svelte/icons/image-off';
	import LayersIcon from '@lucide/svelte/icons/layers';
	import type { CatalogItem } from '#lib/catalog.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { downloadHref } from '#lib/download.js';
	import { itemTypeText } from '#lib/item-kind.js';

	let {
		item,
		storeThumbnails = false,
		download = false
	}: { item: CatalogItem; storeThumbnails?: boolean; download?: boolean } = $props();

	let rendered: string | null = $state(null);
	let storedFailed = $state(false);
	let failed = $state(false);

	const stored = $derived(
		item.thumbnail?.stored && !storedFailed
			? `/api/files/${item.thumbnail.instanceId}/thumbnail`
			: null
	);
	const src = $derived(stored ?? rendered);

	/**
	 * Renders a thumbnail the server does not store yet once the tile scrolls into view, and lets
	 * admins store it for later visitors. Cornerstone is browser-only.
	 */
	const lazyThumbnail: Attachment<HTMLElement> = (element) => {
		const thumbnail = item.thumbnail;
		const kind = item.kind;
		if (!thumbnail || kind === 'sr' || (thumbnail.stored && !storedFailed)) return;
		const store = storeThumbnails;
		let cancelled = false;
		const observer = new IntersectionObserver(
			async (entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				observer.disconnect();
				try {
					const { loadThumbnail, storeThumbnail } = await import('#lib/viewer/thumbnails.js');
					const url = await loadThumbnail(thumbnail.instanceId, kind, thumbnail.frames);
					if (!cancelled) rendered = url;
					// Failures are harmless: the next admin visit tries again.
					if (store) storeThumbnail(thumbnail.instanceId, url).catch(() => {});
				} catch {
					if (!cancelled) failed = true;
				}
			},
			{ rootMargin: '200px' }
		);
		observer.observe(element);
		return () => {
			cancelled = true;
			observer.disconnect();
		};
	};

	const Icon = $derived.by(() => {
		if (failed) return ImageOffIcon;
		if (item.kind === 'stl') return BoxIcon;
		if (item.kind === 'pdf') return FileTextIcon;
		return item.volume ? LayersIcon : ImageIcon;
	});
	const count = $derived(item.instanceCount > 1 ? ` · ${item.instanceCount} images` : '');
</script>

<li class="relative flex min-w-0 flex-col overflow-hidden rounded-lg bg-card hover:tint-muted">
	<div
		class="dark flex aspect-square items-center justify-center bg-viewport text-muted-foreground"
		{@attach lazyThumbnail}
	>
		{#if src}
			<img
				{src}
				alt=""
				loading="lazy"
				decoding="async"
				class="h-full w-full object-contain"
				onerror={() => (storedFailed = true)}
			/>
		{:else}
			<Icon class="size-10" aria-hidden="true" />
		{/if}
	</div>
	<div class="p-3 @2xl:px-4">
		<a
			href={resolve('/view/[itemId]', { itemId: item.id })}
			title={item.label}
			class="stretched-link block truncate text-sm font-medium"
		>
			{item.label}
		</a>
		<p class="truncate text-xs text-muted-foreground">
			{itemTypeText(item)}<span class="@max-md:hidden">{count}</span>
		</p>
	</div>
	{#if download}
		<Button
			variant="ghost"
			size="icon-sm"
			href={downloadHref({ item: item.id })}
			download
			aria-label="Download {item.label}"
			title="Download"
			class="absolute top-2 right-2 bg-card text-foreground hover:bg-card hover:tint-accent"
		>
			<DownloadIcon />
		</Button>
	{/if}
</li>
