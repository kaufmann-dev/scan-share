import { describe, expect, it } from 'vitest';
import { packSlices, unpackSlices } from './view-slices';

describe('slice packing', () => {
	const slices = [
		{ dicom: new Uint8Array([1, 2, 3]), pixels: new Uint8Array([4]) },
		{ dicom: new Uint8Array(), pixels: new Uint8Array([5, 6]) },
		{ dicom: new Uint8Array([7]), pixels: new Uint8Array() }
	];

	it('restores every slice in buffers of their own', () => {
		const unpacked = unpackSlices(packSlices(slices));
		expect(unpacked).toEqual(slices);
		expect(unpacked[1].pixels.buffer.byteLength).toBe(2);
	});

	it('rejects a truncated body', () => {
		expect(() => unpackSlices(packSlices(slices).subarray(0, -1))).toThrow('incomplete');
	});
});
