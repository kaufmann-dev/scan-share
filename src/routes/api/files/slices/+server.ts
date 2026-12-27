import { setImmediate } from 'node:timers/promises';
import { error } from '@sveltejs/kit';
import { and, eq, inArray } from 'drizzle-orm';
import { MAX_SLICES, packSlices, type SliceData } from '#lib/view-slices.js';
import { canAccessItem } from '#lib/server/access.js';
import { acceptedEncoding, compress } from '#lib/server/compression.js';
import { db } from '#lib/server/db/index.js';
import { instance } from '#lib/server/db/schema.js';
import { UnsupportedFramesError, viewSlice } from '#lib/server/dicom/view-slice.js';
import { resolveStoredPath } from '#lib/server/storage.js';
import { idSchema } from '#lib/server/validation.js';
import type { RequestHandler } from './$types';

/** Reads `<instance id>:<frame>` values, with frames counted from 0. */
function parseSlices(values: string[]): { id: string; frame: number }[] | null {
	if (values.length === 0 || values.length > MAX_SLICES) return null;
	const slices = values.map((value) => {
		const [id, frame] = value.split(':');
		return { id, frame: /^\d{1,6}$/.test(frame ?? '') ? Number(frame) : -1 };
	});
	return slices.every(({ id, frame }) => frame >= 0 && idSchema.safeParse(id).success)
		? slices
		: null;
}

/**
 * Serves slices of an item compressed for viewing: `?item=<id>&slice=<instance id>:<frame>&…`, in
 * the format of `packSlices`. Answers 415 when the frames of a multi-frame file cannot be read
 * separately; the viewer then downloads the whole file.
 */
export const GET: RequestHandler = async ({ url, locals, request }) => {
	const itemId = url.searchParams.get('item') ?? '';
	const requested = parseSlices(url.searchParams.getAll('slice'));
	if (!requested || !idSchema.safeParse(itemId).success || !(await canAccessItem(locals, itemId))) {
		error(404, 'Not found');
	}
	const ids = [...new Set(requested.map(({ id }) => id))];
	const rows = await db
		.select({
			id: instance.id,
			path: instance.path,
			size: instance.size,
			geometry: instance.geometry
		})
		.from(instance)
		.where(and(eq(instance.itemId, itemId), inArray(instance.id, ids)));
	const instances = new Map(rows.map((row) => [row.id, row]));

	const slices: SliceData[] = [];
	for (const { id, frame } of requested) {
		const row = instances.get(id);
		const frames = row?.geometry?.frames ?? 1;
		if (!row || frame >= frames) error(404, 'Not found');
		try {
			const path = resolveStoredPath(row.path);
			slices.push(await viewSlice(path, { frame, frames, size: row.size }));
		} catch (cause) {
			if (cause instanceof UnsupportedFramesError) error(415, 'Frames cannot be read separately');
			throw cause;
		}
		// Encoding blocks for a few milliseconds per slice; let other requests run in between.
		await setImmediate();
		if (request.signal.aborted) break;
	}

	const encoding = acceptedEncoding(request.headers.get('accept-encoding'));
	const packed = packSlices(slices);
	const body = encoding ? await compress(packed, encoding) : packed;
	return new Response(body, {
		headers: {
			'content-type': 'application/octet-stream',
			'content-length': String(body.byteLength),
			...(encoding && { 'content-encoding': encoding }),
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff'
		}
	});
};
