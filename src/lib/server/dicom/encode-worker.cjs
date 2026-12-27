// Runs in the worker threads of `encoder.ts`, which passes this file as text. That makes it CommonJS.
/* eslint-disable @typescript-eslint/no-require-imports */
const { parentPort, workerData } = require('node:worker_threads');

/** @type {Promise<import('@cornerstonejs/codec-openjph').OpenJph>} */
const codec = require(workerData.codecPath)();

/**
 * Whether every value fits the stored bits; old files hide overlays in the remaining ones.
 * @param {Int16Array | Uint16Array} pixels
 * @param {boolean} signed
 * @param {number} bitsStored
 */
function fitsStoredBits(pixels, signed, bitsStored) {
	const max = 2 ** (signed ? bitsStored - 1 : bitsStored) - 1;
	const min = signed ? -max - 1 : 0;
	// A plain loop is ten times faster than `every` here.
	for (let i = 0; i < pixels.length; i++) {
		if (pixels[i] < min || pixels[i] > max) return false;
	}
	return true;
}

/** @param {import('./encoder').RawImage} image */
async function encode({ frame, rows, columns, signed, bitsStored, step }) {
	const pixels = signed ? new Int16Array(frame.buffer) : new Uint16Array(frame.buffer);
	const encoder = new (await codec).HTJ2KEncoder();
	try {
		encoder
			.getDecodedBuffer({
				width: columns,
				height: rows,
				bitsPerSample: 16,
				componentCount: 1,
				isSigned: signed,
				isUsingColorTransform: false
			})
			.set(frame);
		if (step !== null && fitsStoredBits(pixels, signed, bitsStored)) {
			encoder.setQuality(false, step / 65536);
		} else {
			encoder.setQuality(true, 0);
		}
		encoder.encode();
		return new Uint8Array(encoder.getEncodedBuffer());
	} finally {
		encoder.delete();
	}
}

parentPort?.on('message', async ({ id, image }) => {
	try {
		const encoded = await encode(image);
		parentPort?.postMessage({ id, encoded }, [encoded.buffer]);
	} catch (error) {
		parentPort?.postMessage({ id, error: String(error) });
	}
});
