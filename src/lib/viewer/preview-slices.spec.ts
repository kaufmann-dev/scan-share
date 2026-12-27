import { describe, expect, it } from 'vitest';
import { previewSlices } from './preview-slices';

describe('previewSlices', () => {
	it('spreads the slices evenly and centers them', () => {
		expect(previewSlices(100, 10)).toEqual([4, 14, 24, 34, 44, 54, 64, 74, 84, 94]);
		expect(previewSlices(11, 10)).toEqual([0, 2, 4, 6, 8, 10]);
	});

	it('stays within the volume and the limit', () => {
		for (const count of [129, 257, 600, 1400]) {
			const slices = previewSlices(count);
			expect(slices.length).toBeLessThanOrEqual(128);
			expect(slices[0]).toBeGreaterThanOrEqual(0);
			expect(slices.at(-1)).toBeLessThan(count);
		}
	});

	it('uses every slice of a small volume', () => {
		expect(previewSlices(3)).toEqual([0, 1, 2]);
	});
});
