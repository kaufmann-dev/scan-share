/** Slices that first cover the whole scan as a coarse preview. */
export const PREVIEW_SLICES = 64;

export type LoadOrder = {
	/** Every slice index once: the preview slices, then the rest from the middle outwards. */
	order: number[];
	/** The slices each preview slice stands in for until they arrive. */
	standsInFor: Map<number, number[]>;
};

/**
 * Order in which the slices of a volume load. The viewer opens on the middle slice, so the
 * remaining slices follow by their distance from it.
 */
export function loadOrder(count: number, previewSlices = PREVIEW_SLICES): LoadOrder {
	const stride = Math.max(1, Math.ceil(count / previewSlices));
	const standsInFor = new Map<number, number[]>();
	for (let start = 0; start < count; start += stride) {
		const group = Array.from({ length: Math.min(stride, count - start) }, (_, i) => start + i);
		const [center] = group.splice(group.length >> 1, 1);
		standsInFor.set(center, group);
	}
	const middle = count >> 1;
	const byDistance = (a: number, b: number) => Math.abs(a - middle) - Math.abs(b - middle);
	const preview = [...standsInFor.keys()].sort(byDistance);
	const rest = [...standsInFor.values()].flat().sort(byDistance);
	return { order: [...preview, ...rest], standsInFor };
}
