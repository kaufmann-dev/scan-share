<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import {
		cache,
		CONSTANTS,
		Enums,
		RenderingEngine,
		setVolumesForViewports,
		utilities,
		type Types
	} from '@cornerstonejs/core';
	import { CrosshairsTool, ToolGroupManager, type Types as ToolTypes } from '@cornerstonejs/tools';
	import { Progress } from '#lib/components/ui/progress/index.js';
	import * as Segmented from '#lib/components/segmented/index.js';
	import BoxIcon from '@lucide/svelte/icons/box';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import LayoutGridIcon from '@lucide/svelte/icons/layout-grid';
	import { IsMobile } from '#lib/hooks/is-mobile.svelte.js';
	import { buttonVariants } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { Slider } from '#lib/components/ui/slider/index.js';
	import {
		add3dTools,
		addViewingTools,
		applyToolBindings,
		CT_WINDOW_PRESETS,
		initCornerstone,
		clearInstanceMetadata,
		voiRange,
		type PrimaryTool,
		type ViewerInstance,
		type WindowPreset
	} from './cornerstone';
	import { adaptiveVolumeQuality } from './adaptive-volume-quality';
	import { MOUSE_HINTS_3D } from './mouse-hints';
	import { loadVolume, releaseVolume, type VolumeStage } from './volume-loader';
	import { presetThreshold, shiftPreset, THRESHOLD_SHIFT } from './volume-threshold';
	import ToolbarGroup from './toolbar-group.svelte';
	import ViewerToolbar from './viewer-toolbar.svelte';

	let {
		itemId,
		instances,
		modality
	}: { itemId: string; instances: ViewerInstance[]; modality: string | null } = $props();

	type Pane = 'axial' | 'sagittal' | 'coronal' | '3d';
	type Layout = 'grid' | Pane;
	const PANES: { id: Pane; label: string }[] = [
		{ id: 'axial', label: 'Axial' },
		{ id: 'sagittal', label: 'Sagittal' },
		{ id: 'coronal', label: 'Coronal' },
		{ id: '3d', label: '3D' }
	];
	const TOOLS: PrimaryTool[] = ['crosshairs', 'scroll', 'windowLevel', 'pan', 'zoom', 'length'];
	const VR_PRESETS = $derived(
		CONSTANTS.VIEWPORT_PRESETS.map((p) => p.name).filter((name) =>
			modality === 'MR' ? name.startsWith('MR') : name.startsWith('CT')
		)
	);

	const uid = crypto.randomUUID();
	const engineId = `engine-${uid}`;
	const volumeId = `cornerstoneStreamingImageVolume:${uid}`;
	const mprGroupId = `mpr-${uid}`;
	const vrGroupId = `vr-${uid}`;
	const viewportIds: Record<Pane, string> = {
		axial: `axial-${uid}`,
		sagittal: `sagittal-${uid}`,
		coronal: `coronal-${uid}`,
		'3d': `3d-${uid}`
	};
	const orthoIds = [viewportIds.axial, viewportIds.sagittal, viewportIds.coronal];

	let elements: Partial<Record<Pane, HTMLDivElement>> = $state({});
	let container: HTMLDivElement;
	let phase: 'downloading' | 'ready' | 'error' = $state('downloading');
	let loaded = $state(0);
	let complete = $state(false);
	let lossy = $state(false);
	let primary: PrimaryTool = $state('crosshairs');
	let layout: Layout = $state('grid');
	// Phones are too small for four panes, so they offer single panes only.
	const isMobile = new IsMobile();
	const shownLayout = $derived(
		(isMobile.current && layout === 'grid' ? 'axial' : layout) as Layout
	);
	// Crosshairs only help when the other planes are visible, so single panes drop them.
	// Switching between single panes keeps the same tools, so the bindings are not reapplied.
	const singlePane = $derived(shownLayout !== 'grid');
	const tools = $derived(singlePane ? TOOLS.filter((t) => t !== 'crosshairs') : TOOLS);
	// The toolbar offers only what acts on the visible panes.
	const showsSlices = $derived(shownLayout !== '3d');
	const shows3d = $derived(shownLayout === 'grid' || shownLayout === '3d');
	const activePrimary = $derived(tools.includes(primary) ? primary : 'scroll');
	// The page re-creates this component per item, so the initial modality is sufficient.
	let vrReady = $state(false);
	let vrPreset = $state(untrack(() => (modality === 'MR' ? 'MR-Default' : 'CT-Bone')));
	const basePreset = $derived(CONSTANTS.VIEWPORT_PRESETS.find((p) => p.name === vrPreset)!);
	// HU thresholds only make sense for CT; MR intensities have no fixed scale.
	const baseThreshold = $derived(modality === 'CT' ? presetThreshold(basePreset) : null);
	let vrThreshold = $state(untrack(() => baseThreshold ?? 0));

	let engine: RenderingEngine | undefined;
	let mprGroup: ToolTypes.IToolGroup | undefined;
	let adaptiveQuality: ReturnType<typeof adaptiveVolumeQuality> | undefined;

	onMount(() => {
		let destroyed = false;
		const abort = new AbortController();
		const resizeObserver = new ResizeObserver(() => engine?.resize(true, false));

		async function start() {
			initCornerstone();
			engine = new RenderingEngine(engineId);
			const { ViewportType, OrientationAxis } = Enums;
			engine.setViewports([
				...(['axial', 'sagittal', 'coronal'] as const).map((pane) => ({
					viewportId: viewportIds[pane],
					type: ViewportType.ORTHOGRAPHIC,
					element: elements[pane]!,
					defaultOptions: {
						orientation: {
							axial: OrientationAxis.AXIAL,
							sagittal: OrientationAxis.SAGITTAL,
							coronal: OrientationAxis.CORONAL
						}[pane],
						background: [0, 0, 0] as Types.Point3
					}
				})),
				{
					viewportId: viewportIds['3d'],
					type: ViewportType.VOLUME_3D,
					element: elements['3d']!,
					defaultOptions: {
						orientation: OrientationAxis.CORONAL,
						background: [0, 0, 0] as Types.Point3
					}
				}
			]);

			await loadVolume({
				itemId,
				instances,
				volumeId,
				signal: abort.signal,
				onProgress: (share) => (loaded = share),
				show
			});
		}

		/** Shows the preview, or the whole scan in its place, keeping what the user changed. */
		async function show({ volumeId, complete: isComplete, encoded }: VolumeStage) {
			const first = phase !== 'ready';
			const before = first ? [] : viewports().map((viewport) => viewState(viewport));
			await setVolumesForViewports(engine!, [{ volumeId }], Object.values(viewportIds));
			if (destroyed) return;
			before.forEach((view, index) => restoreView(viewports()[index], view));
			if (first) {
				setUpTools();
				vrReady = true;
				resetVrThreshold();
				adaptiveQuality = adaptiveVolumeQuality(
					elements['3d']!,
					() => engine?.getViewport(viewportIds['3d']) as Types.IVolumeViewport | undefined
				);
				resizeObserver.observe(container);
			}
			applyVrPreset();
			engine!.render();
			complete = isComplete;
			// Only CT is encoded with a loss.
			lossy = encoded && modality === 'CT';
			phase = 'ready';
		}

		function setUpTools() {
			mprGroup = ToolGroupManager.createToolGroup(mprGroupId)!;
			addViewingTools(mprGroup, TOOLS);
			for (const id of orthoIds) mprGroup.addViewport(id, engineId);
			applyMprTools(mprGroup, tools, activePrimary);

			const vrGroup = ToolGroupManager.createToolGroup(vrGroupId)!;
			add3dTools(vrGroup);
			vrGroup.addViewport(viewportIds['3d'], engineId);
		}

		function reportError(error: unknown) {
			if (destroyed) return;
			console.error(error);
			phase = 'error';
		}

		start().catch(reportError);

		return () => {
			destroyed = true;
			abort.abort();
			adaptiveQuality?.destroy();
			resizeObserver.disconnect();
			ToolGroupManager.destroyToolGroup(mprGroupId);
			ToolGroupManager.destroyToolGroup(vrGroupId);
			engine?.destroy();
			cache.purgeCache();
			releaseVolume();
			clearInstanceMetadata();
		};
	});

	function orthoViewports(): Types.IVolumeViewport[] {
		return orthoIds.map((id) => engine!.getViewport(id) as Types.IVolumeViewport);
	}

	function viewports(): Types.IVolumeViewport[] {
		return Object.values(viewportIds).map((id) => engine!.getViewport(id) as Types.IVolumeViewport);
	}

	function viewState(viewport: Types.IVolumeViewport) {
		return { camera: viewport.getCamera(), voiRange: viewport.getProperties()?.voiRange };
	}

	function restoreView(viewport: Types.IVolumeViewport, view: ReturnType<typeof viewState>) {
		viewport.setCamera(view.camera);
		// The preset of the 3D view defines its colors.
		if (viewport.id !== viewportIds['3d']) viewport.setProperties({ voiRange: view.voiRange });
	}

	/** Binds the tools; disabling the crosshairs also removes their lines. */
	function applyMprTools(group: ToolTypes.IToolGroup, available: PrimaryTool[], tool: PrimaryTool) {
		applyToolBindings(group, available, tool);
		if (!available.includes('crosshairs')) group.setToolDisabled(CrosshairsTool.toolName);
	}

	$effect(() => {
		// Read both before the group check, so the effect tracks them before the group exists.
		const available = tools;
		const tool = activePrimary;
		if (mprGroup) applyMprTools(mprGroup, available, tool);
	});

	function applyWindow(preset: WindowPreset) {
		if (!engine) return;
		for (const viewport of orthoViewports()) viewport.setProperties({ voiRange: voiRange(preset) });
		engine.renderViewports(orthoIds);
	}

	/** Does nothing until the volume is attached: the slider can report a value when it appears. */
	function applyVrPreset() {
		if (!engine || !vrReady) return;
		const viewport = engine.getViewport(viewportIds['3d']) as Types.IVolumeViewport;
		utilities.applyPreset(
			viewport.getDefaultActor().actor as Types.VolumeActor,
			baseThreshold === null ? basePreset : shiftPreset(basePreset, vrThreshold - baseThreshold)
		);
		viewport.render();
	}

	function resetVrThreshold() {
		vrThreshold = baseThreshold ?? 0;
	}

	function reset() {
		if (!engine) return;
		for (const viewport of orthoViewports()) {
			viewport.resetCamera();
			viewport.resetProperties();
		}
		if (vrReady) {
			(engine.getViewport(viewportIds['3d']) as Types.IVolumeViewport).resetCamera();
			resetVrThreshold();
			applyVrPreset();
		}
		engine.render();
	}

	// Hiding or showing panes does not resize the container, so the observer does not notice it.
	// Cornerstone skips resizing while a render is scheduled (tool changes schedule one), which
	// would leave a pane that was attached while hidden blank, so resize on the next frame.
	$effect(() => {
		void shownLayout;
		const frame = requestAnimationFrame(() => engine?.resize(true, false));
		return () => cancelAnimationFrame(frame);
	});
</script>

<ViewerToolbar
	tools={showsSlices ? tools : []}
	primary={activePrimary}
	onPrimary={(tool) => (primary = tool)}
	presets={showsSlices && modality === 'CT' ? CT_WINDOW_PRESETS : []}
	onPreset={applyWindow}
	onReset={reset}
	hint={showsSlices ? undefined : MOUSE_HINTS_3D}
>
	<ToolbarGroup>
		<Segmented.Root
			size="sm"
			value={shownLayout}
			onValueChange={(value) => (layout = value as Layout)}
			aria-label="Layout"
		>
			{#if !isMobile.current}
				<Segmented.Item value="grid"><LayoutGridIcon />All</Segmented.Item>
			{/if}
			{#each PANES as pane (pane.id)}
				<Segmented.Item value={pane.id}>{pane.label}</Segmented.Item>
			{/each}
		</Segmented.Root>
	</ToolbarGroup>
	{#if shows3d}{@render controls3d()}{/if}
</ViewerToolbar>

{#snippet controls3d()}
	<!-- On phones, Reset stays beside the layout. -->
	<ToolbarGroup class="max-sm:order-last max-sm:w-full">
		<DropdownMenu.Root>
			<DropdownMenu.Trigger
				class={buttonVariants({ variant: 'secondary', size: 'sm' })}
				disabled={!vrReady}
				aria-label="3D preset: {vrPreset}"
			>
				<BoxIcon />3D: {vrPreset}<ChevronDownIcon />
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="min-w-64">
				<DropdownMenu.Label>3D presets</DropdownMenu.Label>
				<DropdownMenu.RadioGroup
					value={vrPreset}
					onValueChange={(value) => {
						vrPreset = value;
						resetVrThreshold();
						applyVrPreset();
					}}
				>
					{#each VR_PRESETS as name (name)}
						<DropdownMenu.RadioItem value={name}>{name}</DropdownMenu.RadioItem>
					{/each}
				</DropdownMenu.RadioGroup>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		{#if baseThreshold !== null}
			<div class="flex items-center gap-2 text-sm max-sm:flex-1">
				<span class="text-muted-foreground max-sm:sr-only">Threshold</span>
				<Slider
					type="single"
					class="min-w-20 sm:w-24 min-[90rem]:w-32"
					min={baseThreshold - THRESHOLD_SHIFT.below}
					max={baseThreshold + THRESHOLD_SHIFT.above}
					step={THRESHOLD_SHIFT.step}
					value={vrThreshold}
					onValueChange={(value) => {
						vrThreshold = value;
						adaptiveQuality?.interact();
						applyVrPreset();
					}}
					disabled={!vrReady}
					aria-label="3D threshold in HU"
				/>
				<span class="min-w-14 text-right whitespace-nowrap tabular-nums">
					{Math.round(vrThreshold)} HU
				</span>
			</div>
		{/if}
	</ToolbarGroup>
{/snippet}

<div class="dark relative min-h-0 flex-1 bg-viewport text-foreground" bind:this={container}>
	<div
		class={[
			'grid h-full w-full gap-px bg-border',
			shownLayout === 'grid' ? 'grid-cols-2 grid-rows-2' : 'grid-cols-1'
		]}
	>
		{#each PANES as pane (pane.id)}
			<div
				class={[
					'relative min-h-0 min-w-0 bg-viewport',
					shownLayout !== 'grid' && shownLayout !== pane.id && 'hidden'
				]}
			>
				<div
					class="h-full w-full"
					bind:this={elements[pane.id]}
					oncontextmenu={(e) => e.preventDefault()}
					role="img"
					aria-label="{pane.label} view"
				></div>
				<span class="pointer-events-none absolute top-2 left-3 text-xs font-medium">
					{pane.label}
				</span>
				{#if pane.id === '3d' && complete && shownLayout === 'grid'}
					<span
						class="pointer-events-none absolute bottom-1 left-1.5 rounded-sm bg-viewport px-1.5 py-1 text-xs text-muted-foreground pointer-coarse:hidden"
					>
						{MOUSE_HINTS_3D}
					</span>
				{/if}
			</div>
		{/each}
	</div>

	{#if phase !== 'ready'}
		<div class="absolute inset-0 flex items-center justify-center bg-viewport px-4 text-sm">
			{#if phase === 'error'}
				<p role="alert">This series could not be loaded. Reload the page to try again.</p>
			{:else}
				<div class="w-full max-w-xs text-center" role="status">
					<p>Loading images…</p>
					<Progress class="mt-3" value={loaded} max={1} />
				</div>
			{/if}
		</div>
	{:else if !complete}
		<div
			class="pointer-events-none absolute bottom-3 left-1/2 w-72 -translate-x-1/2 rounded-lg border bg-popover px-4 py-3 text-center text-xs"
			role="status"
		>
			<p>Preview: loading full detail, {Math.floor(loaded * 100)}%</p>
			<Progress class="mt-2" value={loaded} max={1} />
		</div>
	{:else if lossy}
		<span class="pointer-events-none absolute top-2 right-3 text-xs text-muted-foreground">
			Compressed for viewing
		</span>
	{/if}
</div>
