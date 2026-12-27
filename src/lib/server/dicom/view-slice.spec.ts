import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import openJphFactory from '@cornerstonejs/codec-openjph';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseDicom } from './parse';
import { ctSlice, writeDicom } from './test-utils';
import { UnsupportedFramesError, viewSlice } from './view-slice';

const SIZE = 64;
let dir: string;
beforeAll(async () => {
	dir = await mkdtemp(path.join(tmpdir(), 'slices-'));
});
afterAll(() => rm(dir, { recursive: true }));

/** Smooth structures with some noise, as stored by a CT (0 is -1024 HU). */
function phantom(frames = 1): Uint16Array {
	return new Uint16Array(SIZE * SIZE * frames).map(
		(_, i) => 1000 + Math.round(400 * Math.sin(i / 300)) + ((i * 7919) % 23)
	);
}

async function store(pixels: ArrayLike<number> & { buffer: ArrayBufferLike }, overrides = {}) {
	const bytes = writeDicom(
		ctSlice(0, {
			Rows: SIZE,
			Columns: SIZE,
			SamplesPerPixel: 1,
			PhotometricInterpretation: 'MONOCHROME2',
			BitsAllocated: 16,
			BitsStored: 12,
			HighBit: 11,
			PixelRepresentation: 0,
			RescaleSlope: 1,
			RescaleIntercept: -1024,
			PixelData: [pixels.buffer],
			_vrMap: { PixelData: 'OW' },
			...overrides
		})
	);
	const file = path.join(dir, crypto.randomUUID());
	await writeFile(file, bytes);
	return { file, bytes };
}

async function decode(encoded: Uint8Array): Promise<Uint16Array> {
	const decoder = new (await openJphFactory()).HTJ2KDecoder();
	decoder.getEncodedBuffer(encoded.length).set(encoded);
	decoder.decode();
	const pixels = new Uint8Array(decoder.getDecodedBuffer());
	decoder.delete();
	return new Uint16Array(pixels.buffer);
}

const largestError = (a: Uint16Array, b: Uint16Array) =>
	a.reduce((max, value, i) => Math.max(max, Math.abs(value - b[i])), 0);

describe('viewSlice', () => {
	it('compresses CT with a small error and keeps its header', async () => {
		const pixels = phantom();
		const { file, bytes } = await store(pixels);
		const slice = await viewSlice(file, { frame: 0, frames: 1, size: bytes.length });
		const error = largestError(await decode(slice.pixels), pixels);
		expect(error).toBeGreaterThan(0);
		expect(error).toBeLessThan(80);
		const header = parseDicom(slice.dicom);
		expect(header.ok && header.dicom.geometry.position).toEqual([0, 0, 0]);
	});

	it('keeps other modalities, unknown scales and values beyond the stored bits exact', async () => {
		const overlay = phantom().map((value, i) => (i % 97 ? value : value | 0x8000));
		for (const [pixels, overrides] of [
			[phantom(), { Modality: 'MR' }],
			[phantom(), { RescaleSlope: undefined }],
			[overlay, {}]
		] as const) {
			const { file, bytes } = await store(pixels, overrides);
			const slice = await viewSlice(file, { frame: 0, frames: 1, size: bytes.length });
			expect(largestError(await decode(slice.pixels), pixels)).toBe(0);
		}
	});

	it('reads single frames and sends the header with the first one', async () => {
		const pixels = phantom(3);
		const { file, bytes } = await store(pixels, { NumberOfFrames: 3, Modality: 'MR' });
		const options = { frames: 3, size: bytes.length };
		expect((await viewSlice(file, { frame: 0, ...options })).dicom.length).toBeGreaterThan(0);
		const last = await viewSlice(file, { frame: 2, ...options });
		expect(last.dicom).toHaveLength(0);
		expect(await decode(last.pixels)).toEqual(pixels.slice(SIZE * SIZE * 2));
	});

	it('sends other single images unchanged and refuses other multi-frame files', async () => {
		const { file, bytes } = await store(phantom(), { BitsAllocated: 8, BitsStored: 8 });
		const slice = await viewSlice(file, { frame: 0, frames: 1, size: bytes.length });
		expect(slice.dicom).toEqual(bytes);
		expect(slice.pixels).toHaveLength(0);
		await expect(viewSlice(file, { frame: 1, frames: 2, size: bytes.length })).rejects.toThrow(
			UnsupportedFramesError
		);
	});
});
