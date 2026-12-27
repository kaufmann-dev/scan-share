import { init as coreInit, type Types } from '@cornerstonejs/core';
import {
	init as dicomImageLoaderInit,
	prefetchPart10Instance
} from '@cornerstonejs/dicom-image-loader';
import { utilities as metadataUtilities } from '@cornerstonejs/metadata';
import {
	addTool,
	CrosshairsTool,
	Enums as ToolEnums,
	init as toolsInit,
	LengthTool,
	PanTool,
	StackScrollTool,
	WindowLevelTool,
	ZoomTool,
	type Types as ToolTypes
} from '@cornerstonejs/tools';
import { DicomOverlayTool } from './dicom-overlay-tool';
import { rangedDownload } from './ranged-download';
import { TurntableRotateTool } from './turntable-rotate-tool';

/**
 * Two-finger pinch zoom (and pan) on touch screens. It needs its own name next to the zoom tool,
 * which is configured to zoom on one-finger drags instead.
 */
class PinchZoomTool extends ZoomTool {
	static toolName = 'PinchZoom';
}

let initialized = false;

export function initCornerstone(): void {
	if (initialized) return;
	// 16-bit volume textures: half the GPU memory and bandwidth of float32. CT values are integers,
	// so display precision is unaffected.
	// The viewer has its own notes on the preview and the compression.
	coreInit({
		rendering: { preferSizeOverAccuracy: true },
		dangerouslyDisableFidelityIndicator: true,
		debug: {}
	});
	dicomImageLoaderInit({ maxWebWorkers: Math.min(navigator.hardwareConcurrency || 2, 4) });
	toolsInit();
	for (const tool of [
		WindowLevelTool,
		PanTool,
		ZoomTool,
		PinchZoomTool,
		StackScrollTool,
		LengthTool,
		CrosshairsTool,
		TurntableRotateTool,
		DicomOverlayTool
	]) {
		addTool(tool);
	}
	initialized = true;
}

export function imageIdFor(instanceId: string): string {
	return `wadouri:${location.origin}/api/files/${instanceId}`;
}

/** An instance of a DICOM series, with its frame count, file size and patient position. */
export type ViewerInstance = { id: string; frames: number; size: number; position?: number[] };

/** Image IDs of a series: one per single-frame instance, one per frame (`?frame=N`) otherwise. */
export function imageIdsFor(instances: ViewerInstance[]): string[] {
	return instances.flatMap(({ id, frames }) =>
		frames > 1
			? Array.from({ length: frames }, (_, index) => `${imageIdFor(id)}?frame=${index + 1}`)
			: [imageIdFor(id)]
	);
}

/**
 * Downloads and registers whole instances (metadata and compressed frames); decoding then needs no
 * further requests. Frame image IDs resolve to their registered instance. Reports the downloaded
 * bytes.
 */
export async function prefetchInstances(
	instances: ViewerInstance[],
	onProgress: (bytes: number) => void,
	concurrency = 6
): Promise<void> {
	let next = 0;
	let bytes = 0;
	async function worker() {
		while (next < instances.length) {
			const imageId = imageIdFor(instances[next++].id);
			let counted = 0;
			const data = await rangedDownload(imageId.slice('wadouri:'.length), (loaded) => {
				bytes += loaded - counted;
				counted = loaded;
				onProgress(bytes);
			});
			bytes += data.byteLength - counted;
			onProgress(bytes);
			await prefetchPart10Instance(imageId, data);
		}
	}
	await Promise.all(Array.from({ length: concurrency }, worker));
}

/** Releases parsed DICOM metadata and frame data held for the closed series. */
export function clearInstanceMetadata(): void {
	metadataUtilities.clearCacheData();
}

export type PrimaryTool = 'crosshairs' | 'scroll' | 'windowLevel' | 'pan' | 'zoom' | 'length';

export const PRIMARY_TOOL_LABELS: Record<PrimaryTool, string> = {
	crosshairs: 'Crosshairs',
	scroll: 'Scroll',
	windowLevel: 'Window / level',
	pan: 'Pan',
	zoom: 'Zoom',
	length: 'Measure'
};

const TOOL_NAMES: Record<PrimaryTool, string> = {
	crosshairs: CrosshairsTool.toolName,
	scroll: StackScrollTool.toolName,
	windowLevel: WindowLevelTool.toolName,
	pan: PanTool.toolName,
	zoom: ZoomTool.toolName,
	length: LengthTool.toolName
};

const { MouseBindings } = ToolEnums;

/**
 * Middle button pans, right button zooms and the wheel scrolls; the left button (or one finger)
 * runs `primary`. Tools outside `tools` keep their bindings.
 */
export function applyToolBindings(
	toolGroup: ToolTypes.IToolGroup,
	tools: PrimaryTool[],
	primary: PrimaryTool
): void {
	for (const tool of tools) {
		const bindings: { mouseButton: number }[] = [];
		if (tool === primary) bindings.push({ mouseButton: MouseBindings.Primary });
		if (tool === 'pan') bindings.push({ mouseButton: MouseBindings.Auxiliary });
		if (tool === 'zoom') bindings.push({ mouseButton: MouseBindings.Secondary });
		if (tool === 'scroll') bindings.push({ mouseButton: MouseBindings.Wheel });
		// setToolActive merges with previous bindings, so a former primary tool would keep the left button.
		toolGroup.setToolPassive(TOOL_NAMES[tool], { removeAllBindings: true });
		if (bindings.length) toolGroup.setToolActive(TOOL_NAMES[tool], { bindings });
	}
}

export function addViewingTools(toolGroup: ToolTypes.IToolGroup, tools: PrimaryTool[]): void {
	for (const tool of tools) {
		// With pinch-to-zoom, a one-finger drag pans, so the zoom tool would not zoom on touch.
		toolGroup.addTool(TOOL_NAMES[tool], tool === 'zoom' ? { pinchToZoom: false } : undefined);
	}
	addPinchZoom(toolGroup);
}

function addPinchZoom(toolGroup: ToolTypes.IToolGroup): void {
	toolGroup.addTool(PinchZoomTool.toolName);
	toolGroup.setToolActive(PinchZoomTool.toolName, { bindings: [{ numTouchPoints: 2 }] });
}

export function add3dTools(toolGroup: ToolTypes.IToolGroup): void {
	toolGroup.addTool(TurntableRotateTool.toolName);
	toolGroup.addTool(PanTool.toolName);
	toolGroup.addTool(ZoomTool.toolName);
	toolGroup.setToolActive(TurntableRotateTool.toolName, {
		bindings: [{ mouseButton: MouseBindings.Primary }]
	});
	toolGroup.setToolActive(PanTool.toolName, {
		bindings: [{ mouseButton: MouseBindings.Auxiliary }]
	});
	toolGroup.setToolActive(ZoomTool.toolName, {
		bindings: [{ mouseButton: MouseBindings.Secondary }, { mouseButton: MouseBindings.Wheel }]
	});
	addPinchZoom(toolGroup);
}

export type WindowPreset = { label: string; width: number; center: number };

export const CT_WINDOW_PRESETS: WindowPreset[] = [
	{ label: 'Soft tissue', width: 400, center: 40 },
	{ label: 'Bone', width: 1800, center: 400 },
	{ label: 'Lung', width: 1500, center: -600 },
	{ label: 'Brain', width: 80, center: 40 }
];

export function voiRange({ width, center }: WindowPreset) {
	return { lower: center - width / 2, upper: center + width / 2 };
}

function firstNumber(value: number | number[] | undefined): number | undefined {
	const n = Array.isArray(value) ? value[0] : value;
	return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

/** The image's stored window (Window Center/Width), falling back to its pixel value range. */
export function defaultVoiRange(image: Types.IImage): Types.VOIRange {
	const center = firstNumber(image.windowCenter);
	const width = firstNumber(image.windowWidth);
	if (center !== undefined && width)
		return { lower: center - width / 2, upper: center + width / 2 };
	const slope = image.slope ?? 1;
	const intercept = image.intercept ?? 0;
	return {
		lower: image.minPixelValue * slope + intercept,
		upper: image.maxPixelValue * slope + intercept
	};
}
