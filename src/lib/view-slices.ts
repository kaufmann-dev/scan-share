/** Slices of one request. The server encodes them one after the other. */
export const MAX_SLICES = 8;

/** One slice as the viewer receives it. */
export type SliceData = {
	/**
	 * DICOM to register for the instance: its header, the whole file when its pixels are not
	 * re-encoded, or nothing for the later frames of a multi-frame file.
	 */
	dicom: Uint8Array<ArrayBuffer>;
	/** The pixels as an HTJ2K codestream; empty when `dicom` contains them. */
	pixels: Uint8Array<ArrayBuffer>;
};

/** Packs slices into one body: slice count, the two lengths of each slice, then the data. */
export function packSlices(slices: SliceData[]): Uint8Array<ArrayBuffer> {
	const lengths = slices.flatMap(({ dicom, pixels }) => [dicom.length, pixels.length]);
	const head = 4 + lengths.length * 4;
	const body = new Uint8Array(lengths.reduce((sum, length) => sum + length, head));
	const view = new DataView(body.buffer);
	view.setUint32(0, slices.length, true);
	lengths.forEach((length, index) => view.setUint32(4 + index * 4, length, true));
	let offset = head;
	for (const part of slices.flatMap(({ dicom, pixels }) => [dicom, pixels])) {
		body.set(part, offset);
		offset += part.length;
	}
	return body;
}

/** Reverses `packSlices`. Every part gets a buffer of its own, as decoding transfers them. */
export function unpackSlices(body: Uint8Array): SliceData[] {
	const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
	const count = view.getUint32(0, true);
	let offset = 4 + count * 8;
	const next = (index: number) => {
		const length = view.getUint32(4 + index * 4, true);
		if (offset + length > body.length) throw new Error('Image data is incomplete');
		return body.slice(offset, (offset += length));
	};
	return Array.from({ length: count }, (_, i) => ({ dicom: next(i * 2), pixels: next(i * 2 + 1) }));
}
