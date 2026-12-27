declare module '@cornerstonejs/codec-openjph' {
	export type FrameInfo = {
		width: number;
		height: number;
		bitsPerSample: number;
		componentCount: number;
		isSigned: boolean;
		isUsingColorTransform: boolean;
	};
	/** Buffers are views into WASM memory: copy them before the next call, and `delete()` the codec. */
	export class HTJ2KEncoder {
		getDecodedBuffer(info: FrameInfo): Uint8Array;
		/** `step` is the quantization step relative to the sample range; reversible coding ignores it. */
		setQuality(reversible: boolean, step: number): void;
		encode(): void;
		getEncodedBuffer(): Uint8Array;
		delete(): void;
	}
	export class HTJ2KDecoder {
		getEncodedBuffer(length: number): Uint8Array;
		decode(): void;
		getDecodedBuffer(): Uint8Array;
		delete(): void;
	}
	export type OpenJph = {
		HTJ2KEncoder: typeof HTJ2KEncoder;
		HTJ2KDecoder: typeof HTJ2KDecoder;
	};
	export default function factory(): Promise<OpenJph>;
}
