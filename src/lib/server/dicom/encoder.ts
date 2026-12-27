import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import workerSource from './encode-worker.cjs?raw';

/** An uncompressed 16-bit grayscale image. */
export type RawImage = {
	/** Its pixels, in a buffer of their own, which moves to the encoder. */
	frame: Uint8Array<ArrayBuffer>;
	rows: number;
	columns: number;
	signed: boolean;
	bitsStored: number;
	/** Quantization step in stored values, or null to encode without loss. */
	step: number | null;
};

type Reply = { id: number; encoded?: Uint8Array<ArrayBuffer>; error?: string };
type Encoder = { worker: Worker; jobs: Map<number, PromiseWithResolvers<Uint8Array<ArrayBuffer>>> };

const encoders: Encoder[] = [];
let lastId = 0;

function startEncoder(): Encoder {
	const codecPath = createRequire(import.meta.url).resolve('@cornerstonejs/codec-openjph');
	// The source is passed as text because the server build does not bundle worker files.
	const worker = new Worker(workerSource, { eval: true, workerData: { codecPath } });
	const encoder: Encoder = { worker, jobs: new Map() };
	worker.on('message', ({ id, encoded, error }: Reply) => {
		const job = encoder.jobs.get(id);
		encoder.jobs.delete(id);
		if (encoded) job?.resolve(encoded);
		else job?.reject(new Error(`Encoding failed: ${error}`));
	});
	worker.on('error', (error) => {
		encoders.splice(encoders.indexOf(encoder), 1);
		for (const job of encoder.jobs.values()) job.reject(error);
	});
	// Idle workers do not keep the process running.
	worker.unref();
	encoders.push(encoder);
	return encoder;
}

/** Encodes an image as HTJ2K on another CPU core, so that the server keeps responding. */
export function encodeHtj2k(image: RawImage): Promise<Uint8Array<ArrayBuffer>> {
	const idle = encoders.find(({ jobs }) => jobs.size === 0);
	const encoder =
		idle ??
		(encoders.length < availableParallelism()
			? startEncoder()
			: encoders.reduce((a, b) => (b.jobs.size < a.jobs.size ? b : a)));
	const id = ++lastId;
	const job = Promise.withResolvers<Uint8Array<ArrayBuffer>>();
	encoder.jobs.set(id, job);
	encoder.worker.postMessage({ id, image }, [image.frame.buffer]);
	return job.promise;
}
