<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import ContrastIcon from '@lucide/svelte/icons/contrast';
	import CrosshairIcon from '@lucide/svelte/icons/crosshair';
	import HandIcon from '@lucide/svelte/icons/hand';
	import LayersIcon from '@lucide/svelte/icons/layers';
	import RulerIcon from '@lucide/svelte/icons/ruler';
	import SunMediumIcon from '@lucide/svelte/icons/sun-medium';
	import ZoomInIcon from '@lucide/svelte/icons/zoom-in';
	import { buttonVariants } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Segmented from '#lib/components/segmented/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { PRIMARY_TOOL_LABELS, type PrimaryTool, type WindowPreset } from './cornerstone';
	import MouseHint from './mouse-hint.svelte';
	import ResetButton from './reset-button.svelte';
	import Toolbar from './toolbar.svelte';
	import ToolbarGroup from './toolbar-group.svelte';
	import { MOUSE_HINTS_2D, PRIMARY_TOOL_HINTS } from './mouse-hints';

	let {
		tools,
		primary,
		onPrimary,
		presets = [],
		onPreset,
		onReset,
		hint = `${PRIMARY_TOOL_HINTS[primary]} · ${MOUSE_HINTS_2D}`,
		children
	}: {
		/** None when only the 3D view is shown, which has fixed mouse buttons. */
		tools: PrimaryTool[];
		primary: PrimaryTool;
		onPrimary: (tool: PrimaryTool) => void;
		presets?: WindowPreset[];
		onPreset?: (preset: WindowPreset) => void;
		onReset: () => void;
		/** What the mouse does in the view. */
		hint?: string;
		/** More `ToolbarGroup`s, before Reset. */
		children?: Snippet;
	} = $props();

	const icons = {
		crosshairs: CrosshairIcon,
		scroll: LayersIcon,
		windowLevel: SunMediumIcon,
		pan: HandIcon,
		zoom: ZoomInIcon,
		length: RulerIcon
	};
</script>

<Toolbar label="Viewer tools">
	{#if tools.length}
		<ToolbarGroup>
			<Tooltip.Provider>
				<Segmented.Root
					size="sm"
					value={primary}
					onValueChange={(value) => onPrimary(value as PrimaryTool)}
					aria-label="Left mouse button tool"
				>
					{#each tools as tool (tool)}
						{@const Icon = icons[tool]}
						<Tooltip.Root>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<Segmented.Item {...props} value={tool}>
										<Icon />
										<!-- Names only where all groups still fit into one row; the tooltip has them too. -->
										<span class={children ? 'max-[110rem]:sr-only' : 'max-md:sr-only'}>
											{PRIMARY_TOOL_LABELS[tool]}
										</span>
									</Segmented.Item>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content>
								{PRIMARY_TOOL_LABELS[tool]} · {PRIMARY_TOOL_HINTS[tool]}
							</Tooltip.Content>
						</Tooltip.Root>
					{/each}
				</Segmented.Root>
			</Tooltip.Provider>

			{#if presets.length && onPreset}
				<DropdownMenu.Root>
					<DropdownMenu.Trigger class={buttonVariants({ variant: 'secondary', size: 'sm' })}>
						<ContrastIcon /><span class="max-sm:sr-only">Window preset</span><ChevronDownIcon />
					</DropdownMenu.Trigger>
					<DropdownMenu.Content class="min-w-60">
						<DropdownMenu.Label>Window presets</DropdownMenu.Label>
						{#each presets as preset (preset.label)}
							<DropdownMenu.Item onSelect={() => onPreset(preset)}>
								{preset.label}
								<DropdownMenu.Shortcut>W {preset.width} · L {preset.center}</DropdownMenu.Shortcut>
							</DropdownMenu.Item>
						{/each}
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			{/if}
		</ToolbarGroup>
	{/if}
	{@render children?.()}
	<ToolbarGroup>
		<ResetButton label="Reset" compact={Boolean(children)} onclick={onReset} />
	</ToolbarGroup>
</Toolbar>
<MouseHint text={hint} />
