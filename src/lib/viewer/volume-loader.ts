import { cache, imageLoader, metaData, volumeLoader } from '@cornerstonejs/core';
import { prefetchPart10Instance } from '@cornerstonejs/dicom-image-loader';
import { Enums as MetadataEnums, metaData as metadataProviders } from '@cornerstonejs/metadata';
import { MAX_SLICES } from '#lib/view-slices.js';
import { imageIdFor, imageIdsFor, prefetchInstances, type ViewerInstance } from './cornerstone';
import { previewSlices } from './preview-slices';
import {
	downloadSlices,
	forEachConcurrently,
	UnsupportedFramesError,
	type SliceRef
} from './slice-download';

const { COMPRESSED_FRAME_DATA, NATURALIZED } = MetadataEnums.MetadataModules;
const HTJ2K = '1.2.840.10008.1.2.4.203';

/** Downloaded pixels that wait for decoding, by image ID. */
const waitingPixels = new Map<string, Uint8Array>();

const pixelProvider: Parameters<typeof metadataProviders.addTypedProvider>[1] = (
	next,
	query,
	data,
	options
) => {
	const pixelData = waitingPixels.get(query);
	return pixelData ? { transferSyntaxUid: HTJ2K, pixelData } : next(query, data, options);
};

/** What the loader uses of Cornerstone's streaming volume. */
type StreamingVolume = {
	load(callback: () => void): void;
	getLoaderImageOptions(imageId: string): Parameters<typeof imageLoader.loadAndCacheImage>[1];
};

export type VolumeStage = {
	volumeId: string;
	/** Whether this is the whole scan and not its preview. */
	complete: boolean;
	/** Whether the server encoded the pixels for viewing instead of sending the stored ones. */
	encoded: boolean;
};

type LoadOptions = {
	itemId: string;
	instances: ViewerInstance[];
	/** Prefix of the volume IDs. */
	volumeId: string;
	signal: AbortSignal;
	/** Reports the loaded share of the current stage, from 0 to 1. */
	onProgress: (share: number) => void;
	/** Shows a volume in place of the one before it. */
	show: (stage: VolumeStage) => Promise<void>;
};

/**
 * Loads a series in two stages: a preview from evenly spaced slices, then all slices. Each is a
 * volume of its own, so the preview does not change until the whole scan replaces it at once. A
 * small series has only the second stage.
 */
export async function loadVolume(options: LoadOptions): Promise<void> {
	const { itemId, instances, volumeId, signal, onProgress, show } = options;
	const imageIds = imageIdsFor(instances);
	const refs = new Map<string, SliceRef>(
		instances
			.flatMap(({ id, frames }) =>
				Array.from({ length: frames }, (_, frame) => ({ instanceId: id, frame }))
			)
			.map((ref, index) => [imageIds[index], ref])
	);
	let encoded = false;
	/** Whether whole files were downloaded, because their frames cannot be read separately. */
	let wholeFiles = false;

	async function download(requested: string[]) {
		const ids = requested.filter((imageId) => !waitingPixels.has(imageId));
		if (!ids.length) return;
		const slices = await downloadSlices(
			itemId,
			ids.map((imageId) => refs.get(imageId)!),
			signal
		);
		await Promise.all(
			slices.map(async ({ dicom, pixels }, index) => {
				if (dicom.length) {
					const { instanceId } = refs.get(ids[index])!;
					await prefetchPart10Instance(imageIdFor(instanceId), dicom.buffer);
				}
				if (pixels.length) {
					waitingPixels.set(ids[index], pixels);
					encoded = true;
				}
			})
		);
	}

	/** Downloads slices in batches and hands each batch on. */
	async function load(ids: string[], onBatch?: (batch: string[]) => Promise<unknown>) {
		let done = 0;
		const batches = Array.from({ length: Math.ceil(ids.length / MAX_SLICES) }, (_, i) =>
			ids.slice(i * MAX_SLICES, (i + 1) * MAX_SLICES)
		);
		await forEachConcurrently(batches, async (batch) => {
			if (!wholeFiles) await download(batch);
			signal.throwIfAborted();
			await onBatch?.(batch);
			signal.throwIfAborted();
			done += batch.length;
			onProgress(done / ids.length);
		});
	}

	/** Creates a volume from downloaded slices and decodes those that are not in the cache yet. */
	async function create(id: string, ids: string[]): Promise<StreamingVolume> {
		// Cornerstone may reverse the array.
		const created = await volumeLoader.createAndCacheVolume(id, { imageIds: [...ids] });
		const volume = created as unknown as StreamingVolume;
		signal.throwIfAborted();
		await new Promise<void>((resolve) => volume.load(resolve));
		signal.throwIfAborted();
		ids.forEach(releaseUndecoded);
		return volume;
	}

	metadataProviders.addTypedProvider(COMPRESSED_FRAME_DATA, pixelProvider, { priority: 100_000 });

	const firstIds = previewSlices(imageIds.length).map((index) => imageIds[index]);
	try {
		// Single-frame instances carry their own header; the frames of one file share the first's.
		if (instances[0].frames > 1) await download([imageIds[0]]);
		await load(firstIds);
	} catch (error) {
		if (!(error instanceof UnsupportedFramesError)) throw error;
		wholeFiles = true;
		const size = instances.reduce((sum, instance) => sum + instance.size, 0);
		await prefetchInstances(instances, (bytes) => onProgress(bytes / size));
	}
	signal.throwIfAborted();

	if (firstIds.length < imageIds.length) {
		const previewId = `${volumeId}-preview`;
		const preview = await create(previewId, firstIds);
		await show({ volumeId: previewId, complete: false, encoded });
		onProgress(0);
		const shown = new Set(firstIds);
		await load(
			imageIds.filter((imageId) => !shown.has(imageId)),
			(batch) =>
				Promise.all(
					batch.map((imageId) =>
						imageLoader
							.loadAndCacheImage(imageId, preview.getLoaderImageOptions(imageId))
							// A damaged slice stays empty in the volume.
							.catch((error) => {
								if (!signal.aborted) console.error(error);
							})
							.finally(() => releaseUndecoded(imageId))
					)
				)
		);
		await create(volumeId, imageIds);
		await show({ volumeId, complete: true, encoded });
		cache.removeVolumeLoadObject(previewId);
	} else {
		await create(volumeId, imageIds);
		await show({ volumeId, complete: true, encoded });
	}
}

/** Drops the undecoded pixels of a decoded slice, which would add to the memory of the volume. */
function releaseUndecoded(imageId: string) {
	if (waitingPixels.delete(imageId) || imageId.includes('?frame=')) return;
	const natural = metaData.get(NATURALIZED, imageId) as { PixelData?: unknown } | undefined;
	if (natural) delete natural.PixelData;
}

/** Forgets the pixels of a closed volume that were not decoded. */
export function releaseVolume(): void {
	waitingPixels.clear();
}
