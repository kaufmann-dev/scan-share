import { unpackSlices, type SliceData } from '#lib/view-slices.js';

/** A frame (counted from 0) of an instance. */
export type SliceRef = { instanceId: string; frame: number };

const CONCURRENCY = 6;
const ATTEMPTS = 3;

/** The frames of a multi-frame file cannot be loaded separately. */
export class UnsupportedFramesError extends Error {}

/** Downloads slices of an item compressed for viewing in one request, retrying it. */
export async function downloadSlices(
	itemId: string,
	slices: SliceRef[],
	signal: AbortSignal
): Promise<SliceData[]> {
	const query = new URLSearchParams({ item: itemId });
	for (const { instanceId, frame } of slices) query.append('slice', `${instanceId}:${frame}`);
	for (let attempt = 1; ; attempt++) {
		try {
			const response = await fetch(`/api/files/slices?${query}`, { signal });
			if (response.status === 415) throw new UnsupportedFramesError();
			if (!response.ok) throw new Error(`Image data responded with ${response.status}`);
			const data = unpackSlices(new Uint8Array(await response.arrayBuffer()));
			if (data.length !== slices.length) throw new Error('Image data is incomplete');
			return data;
		} catch (error) {
			if (signal.aborted || error instanceof UnsupportedFramesError || attempt === ATTEMPTS) {
				throw error;
			}
			await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
		}
	}
}

/** Runs `task` for every entry in order, a few at a time. Stops at the first failure. */
export async function forEachConcurrently<T>(
	entries: T[],
	task: (entry: T) => Promise<void>
): Promise<void> {
	let next = 0;
	async function worker() {
		while (next < entries.length) {
			try {
				await task(entries[next++]);
			} catch (error) {
				next = entries.length;
				throw error;
			}
		}
	}
	await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}
