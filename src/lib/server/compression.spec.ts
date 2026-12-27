import { gunzipSync, zstdDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { acceptedEncoding, compress } from './compression';

describe('compression', () => {
	it('prefers zstd, falls back to gzip and respects refusals', () => {
		expect(acceptedEncoding('gzip, deflate, br, zstd')).toBe('zstd');
		expect(acceptedEncoding('gzip, deflate, br')).toBe('gzip');
		expect(acceptedEncoding('gzip;q=0.5, zstd;q=0')).toBe('gzip');
		expect(acceptedEncoding('identity')).toBeNull();
		expect(acceptedEncoding(null)).toBeNull();
	});

	it('is lossless', async () => {
		const bytes = new Uint8Array(10_000).map((_, i) => (i * i) % 256);
		expect(new Uint8Array(zstdDecompressSync(await compress(bytes, 'zstd')))).toEqual(bytes);
		expect(new Uint8Array(gunzipSync(await compress(bytes, 'gzip')))).toEqual(bytes);
	});
});
