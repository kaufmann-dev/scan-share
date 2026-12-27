import {
	cache,
	Enums,
	imageLoader,
	metaData,
	utilities,
	volumeLoader,
	type Types
} from '@cornerstonejs/core';
import { prefetchPart10Instance } from '@cornerstonejs/dicom-image-loader';
import { Enums as MetadataEnums, metaData as metadataProviders } from '@cornerstonejs/metadata';
import { MAX_SLICES } from '#lib/view-slices.js';
import { imageIdFor, imageIdsFor, prefetchInstances, type ViewerInstance } from './cornerstone';
import { loadOrder } from './load-order';
import {
	downloadSlices,
	forEachConcurrently,
	UnsupportedFramesError,
	type SliceRef
} from './slice-download';

const { ImageQualityStatus, MetadataModules } = Enums;
const { COMPRESSED_FRAME_DATA, NATURALIZED } = MetadataEnums.MetadataModules;
const HTJ2K = '1.2.840.10008.1.2.4.203';

/** Downloaded pixels that wait for decoding, by image ID. */
const waitingPixels = new Map<string, Uint8Array>();
/** Image planes of slices that are not downloaded yet, by image ID. */
const expectedPlanes = new Map<string, object>();

const pixelProvider: Parameters<typeof metadataProviders.addTypedProvider>[1] = (
	next,
	query,
	data,
	options
) => {
	const pixelData = waitingPixels.get(query);
	return pixelData ? { transferSyntaxUid: HTJ2K, pixelData } : next(query, data, options);
};

const planeProvider = (type: string, imageId: string) =>
	type === MetadataModules.IMAGE_PLANE ? expectedPlanes.get(imageId) : undefined;

/** What the loader uses of Cornerstone's streaming volume. */
type StreamingVolume = {
	load(callback: () => void): void;
	getLoaderImageOptions(imageId: string): Parameters<typeof imageLoader.loadAndCacheImage>[1];
	successCallback(imageId: string, image: Types.IImage): void;
	errorCallback(imageId: string, permanent: boolean, error: unknown): void;
};

type LoadOptions = {
	itemId: string;
	instances: ViewerInstance[];
	volumeId: string;
	signal: AbortSignal;
	/** Reports the loaded share, from 0 to 1. */
	onProgress: (share: number) => void;
	/** Every slice has been decoded. */
	onComplete: () => void;
	/** The download failed after the volume was created. */
	onError: (error: unknown) => void;
};

type LoadingVolume = {
	/** Resolves once the preview is decoded; until then the volume is empty. */
	preview: Promise<void>;
	/** Whether the server encoded the pixels for viewing instead of sending the stored ones. */
	encoded: boolean;
};

/**
 * Creates the volume of a series from its first, middle and last slice, which define its geometry,
 * and returns while the other slices keep loading: first a coarse preview of the whole scan, whose
 * slices also stand in for their neighbors, then the rest from the middle outwards.
 */
export async function loadVolume(options: LoadOptions): Promise<LoadingVolume> {
	const { itemId, instances, volumeId, signal, onProgress, onComplete, onError } = options;
	const imageIds = imageIdsFor(instances);
	const refs = new Map<string, SliceRef>(
		instances
			.flatMap(({ id, frames }) =>
				Array.from({ length: frames }, (_, frame) => ({ instanceId: id, frame }))
			)
			.map((ref, index) => [imageIds[index], ref])
	);
	const downloaded = new Set<string>();
	const preview = Promise.withResolvers<void>();

	async function download(ids: string[]) {
		const missing = ids.filter((imageId) => !downloaded.has(imageId));
		if (!missing.length) return;
		const slices = await downloadSlices(
			itemId,
			missing.map((imageId) => refs.get(imageId)!),
			signal
		);
		await Promise.all(
			slices.map(async ({ dicom, pixels }, index) => {
				const imageId = missing[index];
				if (dicom.length) {
					await prefetchPart10Instance(imageIdFor(refs.get(imageId)!.instanceId), dicom.buffer);
				}
				if (pixels.length) waitingPixels.set(imageId, pixels);
				expectedPlanes.delete(imageId);
				downloaded.add(imageId);
			})
		);
		if (!signal.aborted) onProgress(downloaded.size / imageIds.length);
	}

	try {
		await download([
			...new Set([imageIds[0], imageIds[imageIds.length >> 1], imageIds[imageIds.length - 1]])
		]);
	} catch (error) {
		if (!(error instanceof UnsupportedFramesError)) throw error;
		const size = instances.reduce((sum, instance) => sum + instance.size, 0);
		await prefetchInstances(instances, (bytes) => onProgress(bytes / size));
		for (const imageId of imageIds) downloaded.add(imageId);
	}
	signal.throwIfAborted();
	const encoded = waitingPixels.size > 0;

	// Cornerstone looks up the position of every slice on each render, also of missing ones.
	const plane = metaData.get(MetadataModules.IMAGE_PLANE, imageIds[0]);
	for (const { id, frames, position } of instances) {
		const imageId = imageIdFor(id);
		if (frames === 1 && position && !downloaded.has(imageId)) {
			expectedPlanes.set(imageId, { ...plane, imagePositionPatient: position });
		}
	}
	metaData.addProvider(planeProvider, 10_000);
	metadataProviders.addTypedProvider(COMPRESSED_FRAME_DATA, pixelProvider, { priority: 100_000 });

	/** Cornerstone calls this from `volume.load` with the image IDs in volume order. */
	async function loadImages(ids: string[], volume: StreamingVolume) {
		const { order, standsInFor } = loadOrder(ids.length);
		let previewLeft = standsInFor.size;

		async function show(index: number) {
			const imageId = ids[index];
			try {
				const image = await imageLoader.loadAndCacheImage(
					imageId,
					volume.getLoaderImageOptions(imageId)
				);
				if (signal.aborted) return;
				volume.successCallback(imageId, image);
				for (const neighbor of standsInFor.get(index)?.map((i) => ids[i]) ?? []) {
					if (cache.getImageQuality(neighbor) !== undefined) continue;
					const standIn = {
						...image,
						imageId: neighbor,
						imageQualityStatus: ImageQualityStatus.ADJACENT_REPLICATE
					};
					cache.setPartialImage(neighbor, standIn);
					volume.successCallback(neighbor, standIn);
				}
			} catch (error) {
				if (!signal.aborted) volume.errorCallback(imageId, true, error);
			} finally {
				releaseUndecoded(imageId);
				if (standsInFor.has(index) && --previewLeft === 0) preview.resolve();
			}
		}

		const batches = Array.from({ length: Math.ceil(order.length / MAX_SLICES) }, (_, i) =>
			order.slice(i * MAX_SLICES, (i + 1) * MAX_SLICES)
		);
		await forEachConcurrently(batches, async (batch) => {
			await download(batch.map((index) => ids[index]));
			if (!signal.aborted) await Promise.all(batch.map(show));
		});
	}

	utilities.imageRetrieveMetadataProvider.add(volumeId, {
		create: () => ({
			loadImages: (ids: string[], volume: StreamingVolume) =>
				loadImages(ids, volume).catch((error) => {
					if (!signal.aborted) onError(error);
				})
		})
	});
	const volume = (await volumeLoader.createAndCacheVolume(volumeId, {
		// Cornerstone may reverse the array.
		imageIds: [...imageIds]
	})) as unknown as StreamingVolume;
	signal.throwIfAborted();
	volume.load(onComplete);
	return { preview: preview.promise, encoded };
}

/** Drops the undecoded pixels of a decoded slice, which would add to the memory of the volume. */
function releaseUndecoded(imageId: string) {
	if (waitingPixels.delete(imageId) || imageId.includes('?frame=')) return;
	const natural = metaData.get(NATURALIZED, imageId) as { PixelData?: unknown } | undefined;
	if (natural) delete natural.PixelData;
}

/** Forgets a closed volume. */
export function releaseVolume(): void {
	utilities.imageRetrieveMetadataProvider.clear();
	waitingPixels.clear();
	expectedPlanes.clear();
}
