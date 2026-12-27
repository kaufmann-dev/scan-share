import { afterEach, describe, expect, it, vi } from 'vitest';
import { packSlices } from '#lib/view-slices.js';
import { downloadSlices, forEachConcurrently, UnsupportedFramesError } from './slice-download';

const data = [{ dicom: new Uint8Array([1]), pixels: new Uint8Array([2, 3]) }];
const refs = [{ instanceId: 'a', frame: 4 }];
const signal = new AbortController().signal;

function serve(...responses: (() => Response)[]) {
	const fetchMock = vi.fn(async (url: string) => {
		void url;
		return responses[Math.min(fetchMock.mock.calls.length, responses.length) - 1]();
	});
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}
const ok = () => new Response(packSlices(data));
const failure = () => new Response(null, { status: 502 });

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('downloadSlices', () => {
	it('requests the slices of an item', async () => {
		const fetchMock = serve(ok);
		expect(await downloadSlices('i', refs, signal)).toEqual(data);
		expect(fetchMock.mock.calls[0][0]).toBe('/api/files/slices?item=i&slice=a%3A4');
	});

	it('retries, and gives up after three attempts', async () => {
		vi.useFakeTimers();
		serve(failure, failure, ok);
		const retried = downloadSlices('i', refs, signal);
		await vi.runAllTimersAsync();
		expect(await retried).toEqual(data);

		const fetchMock = serve(failure);
		const failed = expect(downloadSlices('i', refs, signal)).rejects.toThrow('502');
		await vi.runAllTimersAsync();
		await failed;
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});

	it('does not retry unsupported frames', async () => {
		const fetchMock = serve(() => new Response(null, { status: 415 }));
		await expect(downloadSlices('i', refs, signal)).rejects.toThrow(UnsupportedFramesError);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});

describe('forEachConcurrently', () => {
	it('starts nothing new after a failure', async () => {
		const started: number[] = [];
		const run = forEachConcurrently([...Array(50).keys()], async (entry) => {
			started.push(entry);
			await Promise.resolve();
			if (entry === 0) throw new Error('failed');
		});
		await expect(run).rejects.toThrow('failed');
		expect(started.length).toBeLessThan(20);
	});
});
