import { describe, expect, it } from 'vitest';
import { loadOrder } from './load-order';

describe('loadOrder', () => {
	it('contains every slice exactly once', () => {
		for (const count of [1, 3, 64, 65, 1400]) {
			const { order } = loadOrder(count);
			expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i));
		}
	});

	it('starts with evenly spaced slices that stand in for all others', () => {
		const { order, standsInFor } = loadOrder(100, 10);
		const preview = order.slice(0, 10).sort((a, b) => a - b);
		expect(preview).toEqual([5, 15, 25, 35, 45, 55, 65, 75, 85, 95]);
		expect(standsInFor.get(15)).toEqual([10, 11, 12, 13, 14, 16, 17, 18, 19]);
	});

	it('continues from the middle outwards', () => {
		expect(loadOrder(100, 10).order.slice(10, 14)).toEqual([50, 49, 51, 48]);
	});

	it('needs no stand-ins for small series', () => {
		expect([...loadOrder(30).standsInFor.values()].flat()).toEqual([]);
	});
});
