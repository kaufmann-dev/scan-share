import { open, type FileHandle } from 'node:fs/promises';
import openJphFactory, { type OpenJph } from '@cornerstonejs/codec-openjph';
import dicomParser, { type DataSet } from 'dicom-parser';
import type { SliceData } from '#lib/view-slices.js';

/**
 * Quantization step for CT in Hounsfield units. On real chest and abdomen scans it leaves about a
 * tenth of the size with an RMS error of 6 HU, which is below their noise.
 */
const CT_STEP_HU = 14;

const PIXEL_DATA = 'x7fe00010';
const IMPLICIT_LITTLE_ENDIAN = '1.2.840.10008.1.2';
const EXPLICIT_LITTLE_ENDIAN = '1.2.840.10008.1.2.1';

/** Files up to this size are read at once; larger ones only up to their pixels first. */
const WHOLE_FILE_BYTES = 4 * 1024 * 1024;
const MAX_HEADER_BYTES = 64 * 1024 * 1024;

/** The frames of a multi-frame file cannot be read separately. */
export class UnsupportedFramesError extends Error {}

let codec: Promise<OpenJph> | undefined;
const loadCodec = () => (codec ??= openJphFactory());

type Layout = {
	/** Bytes before the pixel data element: a complete DICOM file without its pixels. */
	headerLength: number;
	/** Offset of the first frame. */
	offset: number;
	rows: number;
	columns: number;
	signed: boolean;
	bitsStored: number;
	/** Quantization step in stored values, or null to encode without loss. */
	step: number | null;
};

/** The rescale slope, which multi-frame files keep in their functional groups. */
function rescaleSlope(dataset: DataSet): number | undefined {
	const direct = dataset.floatString('x00281053');
	if (direct !== undefined) return direct;
	for (const groups of ['x52009229', 'x52009230']) {
		const group = dataset.elements[groups]?.items?.[0]?.dataSet;
		const transformation = group?.elements.x00289145?.items?.[0]?.dataSet;
		const slope = transformation?.floatString('x00281053');
		if (slope !== undefined) return slope;
	}
	return undefined;
}

/**
 * Locates the pixels from the start of a file; null when it ends before them. `'unsupported'` means
 * anything but uncompressed 16-bit grayscale.
 */
function pixelLayout(start: Uint8Array, frame: number): Layout | 'unsupported' | null {
	let dataset: DataSet;
	try {
		dataset = dicomParser.parseDicom(start, { untilTag: PIXEL_DATA });
	} catch {
		return null;
	}
	const element = dataset.elements[PIXEL_DATA];
	if (!element) return null;
	const transferSyntax = dataset.string('x00020010');
	const implicit = transferSyntax === IMPLICIT_LITTLE_ENDIAN;
	const rows = dataset.uint16('x00280010');
	const columns = dataset.uint16('x00280011');
	if (
		(!implicit && transferSyntax !== EXPLICIT_LITTLE_ENDIAN) ||
		!rows ||
		!columns ||
		dataset.uint16('x00280100') !== 16 ||
		(dataset.uint16('x00280002') ?? 1) !== 1 ||
		!dataset.string('x00280004')?.startsWith('MONOCHROME') ||
		element.length < rows * columns * 2 * (frame + 1)
	) {
		return 'unsupported';
	}
	const slope = Math.abs(rescaleSlope(dataset) ?? 0);
	return {
		// Tag and length take 8 bytes; explicit VRs add the VR and two reserved bytes.
		headerLength: element.dataOffset - (implicit ? 8 : 12),
		offset: element.dataOffset,
		rows,
		columns,
		signed: dataset.uint16('x00280103') === 1,
		bitsStored: dataset.uint16('x00280101') ?? 16,
		// Only CT has a fixed scale that says which differences are invisible.
		step: dataset.string('x00080060') === 'CT' && slope ? CT_STEP_HU / slope : null
	};
}

async function read(file: FileHandle, offset: number, length: number) {
	const bytes = new Uint8Array(length);
	let done = 0;
	while (done < length) {
		const { bytesRead } = await file.read(bytes, done, length - done, offset + done);
		if (bytesRead === 0) throw new Error('Stored file is truncated');
		done += bytesRead;
	}
	return bytes;
}

/** Whether every value fits the stored bits; old files hide overlays in the remaining ones. */
function fitsStoredBits(pixels: Int16Array | Uint16Array, { signed, bitsStored }: Layout) {
	const max = 2 ** (signed ? bitsStored - 1 : bitsStored) - 1;
	const min = signed ? -max - 1 : 0;
	return pixels.every((value) => value >= min && value <= max);
}

async function encode(frame: Uint8Array<ArrayBuffer>, layout: Layout) {
	const { rows, columns, signed, step } = layout;
	const pixels = signed ? new Int16Array(frame.buffer) : new Uint16Array(frame.buffer);
	const encoder = new (await loadCodec()).HTJ2KEncoder();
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
		if (step !== null && fitsStoredBits(pixels, layout)) encoder.setQuality(false, step / 65536);
		else encoder.setQuality(true, 0);
		encoder.encode();
		return new Uint8Array(encoder.getEncodedBuffer());
	} finally {
		encoder.delete();
	}
}

/**
 * Prepares one slice of a stored file for the viewer. CT is compressed with a small loss and other
 * uncompressed 16-bit images without; anything else is sent as it is. The stored file, which
 * downloads serve, stays unchanged. `frame` counts from 0; the header comes with the first one.
 */
export async function viewSlice(
	path: string,
	{ frame, frames, size }: { frame: number; frames: number; size: number }
): Promise<SliceData> {
	const file = await open(path);
	try {
		let start = await read(file, 0, Math.min(size, WHOLE_FILE_BYTES));
		let layout = pixelLayout(start, frame);
		while (!layout && start.length < Math.min(size, MAX_HEADER_BYTES)) {
			start = await read(file, 0, Math.min(size, start.length * 4));
			layout = pixelLayout(start, frame);
		}
		if (!layout || layout === 'unsupported') {
			if (frames > 1) throw new UnsupportedFramesError();
			const dicom = start.length === size ? start : await read(file, 0, size);
			return { dicom, pixels: new Uint8Array() };
		}
		const length = layout.rows * layout.columns * 2;
		const offset = layout.offset + frame * length;
		const pixels =
			offset + length <= start.length
				? start.slice(offset, offset + length)
				: await read(file, offset, length);
		return {
			dicom: frame === 0 ? start.slice(0, layout.headerLength) : new Uint8Array(),
			pixels: await encode(pixels, layout)
		};
	} finally {
		await file.close();
	}
}
