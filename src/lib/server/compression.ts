import { promisify } from 'node:util';
import { constants, createGzip, createZstdCompress, gzip, zstdCompress } from 'node:zlib';

export type Encoding = 'zstd' | 'gzip';

// The fastest levels: scans are noisy, so higher ones save little and would delay the response.
const ZSTD = { params: { [constants.ZSTD_c_compressionLevel]: 1 } };
const GZIP = { level: 1 };

/** The fastest content coding the client accepts, or null for none. */
export function acceptedEncoding(acceptEncoding: string | null): Encoding | null {
	const accepted = (acceptEncoding ?? '')
		.split(',')
		.map((entry) => entry.trim().toLowerCase())
		.filter((entry) => !/;\s*q=0(\.0*)?$/.test(entry))
		.map((entry) => entry.split(';')[0].trim());
	return (['zstd', 'gzip'] as const).find((encoding) => accepted.includes(encoding)) ?? null;
}

export function compress(bytes: Uint8Array, encoding: Encoding): Promise<Uint8Array<ArrayBuffer>> {
	return encoding === 'zstd' ? promisify(zstdCompress)(bytes, ZSTD) : promisify(gzip)(bytes, GZIP);
}

export function compressStream(encoding: Encoding) {
	return encoding === 'zstd' ? createZstdCompress(ZSTD) : createGzip(GZIP);
}
