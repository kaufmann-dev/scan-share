/** Most slices that a preview consists of. */
export const PREVIEW_SLICES = 128;

/**
 * Indices of the slices that make up the preview of a volume. They are evenly spaced, because they
 * form a volume of their own. A volume with few slices is its own preview.
 */
export function previewSlices(count: number, most = PREVIEW_SLICES): number[] {
	const stride = Math.max(1, Math.ceil(count / most));
	const length = Math.ceil(count / stride);
	const first = Math.floor((count - 1 - (length - 1) * stride) / 2);
	return Array.from({ length }, (_, i) => first + i * stride);
}
