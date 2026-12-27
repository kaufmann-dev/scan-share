<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import FilesIcon from '@lucide/svelte/icons/files';
	import FolderUpIcon from '@lucide/svelte/icons/folder-up';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Progress } from '#lib/components/ui/progress/index.js';
	import type { MissingThumbnail } from '#lib/catalog.js';
	import { formatBytes } from '#lib/format.js';

	let { projectId }: { projectId: string } = $props();

	type Upload = { file: File; name: string };
	type Tally = { added: number; duplicate: number; skipped: number; failed: number };

	const CONCURRENCY = 4;
	/** Large files go up in chunks, each short enough for server and proxy request timeouts. */
	const CHUNK_SIZE = 8 * 1024 * 1024;
	const ATTEMPTS = 3;

	let folderInput: HTMLInputElement;
	let filesInput: HTMLInputElement;
	let dragging = $state(false);
	let running = $state(false);
	let total = $state(0);
	let done = $state(0);
	let sentBytes = $state(0);
	let totalBytes = $state(0);
	let tally: Tally = $state({ added: 0, duplicate: 0, skipped: 0, failed: 0 });
	let finished = $state(false);
	let failure = $state('');
	let previews: { done: number; total: number; failed: number } | null = $state(null);

	async function readEntry(entry: FileSystemEntry, out: Upload[]): Promise<void> {
		if (entry.isFile) {
			const file = await new Promise<File>((resolve, reject) =>
				(entry as FileSystemFileEntry).file(resolve, reject)
			);
			out.push({ file, name: entry.fullPath.replace(/^\//, '') });
			return;
		}
		const reader = (entry as FileSystemDirectoryEntry).createReader();
		// readEntries returns results in batches until it yields an empty array.
		for (;;) {
			const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
				reader.readEntries(resolve, reject)
			);
			if (batch.length === 0) break;
			for (const child of batch) await readEntry(child, out);
		}
	}

	async function upload(files: Upload[]) {
		const queue = files.filter((f) => !f.file.name.startsWith('.'));
		if (queue.length === 0 || running) return;
		running = true;
		finished = false;
		failure = '';
		total = queue.length;
		done = 0;
		sentBytes = 0;
		totalBytes = queue.reduce((sum, { file }) => sum + file.size, 0);
		tally = { added: 0, duplicate: 0, skipped: 0, failed: 0 };
		previews = null;

		let next = 0;
		async function worker() {
			while (next < queue.length) {
				const { file, name } = queue[next++];
				let sent = 0;
				try {
					const result = await uploadFile(file, name, (bytes) => {
						sent += bytes;
						sentBytes += bytes;
					});
					tally[result.status]++;
				} catch {
					tally.failed++;
				}
				// A failed file's unsent bytes count as handled, so the bar still ends full.
				sentBytes += file.size - sent;
				done++;
			}
		}

		try {
			await Promise.all(Array.from({ length: CONCURRENCY }, worker));
			const response = await fetch(`/api/admin/projects/${projectId}/finalize`, { method: 'POST' });
			if (response.ok) {
				const { missingThumbnails }: { missingThumbnails: MissingThumbnail[] } =
					await response.json();
				await createPreviews(missingThumbnails);
			} else {
				failure = 'The upload finished, but the project could not be updated.';
			}
		} catch {
			failure = 'The connection was lost during the upload.';
		}
		await invalidateAll();
		running = false;
		finished = true;
	}

	/** Sends a file in order, chunk by chunk; the last chunk answers with the ingest result. */
	async function uploadFile(
		file: File,
		name: string,
		onSent: (bytes: number) => void
	): Promise<{ status: keyof Tally }> {
		const upload = crypto.randomUUID();
		for (let offset = 0; ; offset += CHUNK_SIZE) {
			const chunk = file.slice(offset, offset + CHUNK_SIZE);
			const params = new URLSearchParams({
				name,
				upload,
				offset: String(offset),
				size: String(file.size)
			});
			const result: { status: keyof Tally | 'partial' } = await sendChunk(
				`/api/admin/projects/${projectId}/files?${params}`,
				chunk
			);
			onSent(chunk.size);
			if (result.status !== 'partial') return { status: result.status };
		}
	}

	async function sendChunk(url: string, chunk: Blob) {
		for (let attempt = 1; ; attempt++) {
			try {
				const response = await fetch(url, {
					method: 'PUT',
					// Extensionless DICOM files have no MIME type; the body must stay raw bytes.
					headers: { 'content-type': 'application/octet-stream' },
					body: chunk
				});
				if (!response.ok) throw new Error(`${response.status}`);
				return await response.json();
			} catch (error) {
				if (attempt === ATTEMPTS) throw error;
				await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
			}
		}
	}

	/** Renders thumbnails here once and stores them, so viewers load them instead of rendering. */
	async function createPreviews(missing: MissingThumbnail[]) {
		if (missing.length === 0) return;
		previews = { done: 0, total: missing.length, failed: 0 };
		// The reactive proxy, so that progress updates render.
		const current = previews;
		const { loadThumbnail, releaseThumbnailData, storeThumbnail } =
			await import('#lib/viewer/thumbnails.js');
		// loadThumbnail renders a few at a time.
		await Promise.all(
			missing.map(async ({ instanceId, frames, kind }) => {
				try {
					await storeThumbnail(instanceId, await loadThumbnail(instanceId, kind, frames));
				} catch {
					current.failed++;
				}
				current.done++;
			})
		);
		releaseThumbnailData();
	}

	function fromInput(input: HTMLInputElement) {
		const files = [...(input.files ?? [])].map((file) => ({
			file,
			name: file.webkitRelativePath || file.name
		}));
		input.value = '';
		void upload(files);
	}

	async function onDrop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		const entries = [...(event.dataTransfer?.items ?? [])]
			.map((i) => i.webkitGetAsEntry())
			.filter((e): e is FileSystemEntry => e !== null);
		const files: Upload[] = [];
		for (const entry of entries) await readEntry(entry, files);
		void upload(files);
	}
</script>

<svelte:window
	onbeforeunload={(event) => {
		if (running) event.preventDefault();
	}}
/>

<section
	class={[
		'rounded-lg border border-dashed p-6',
		dragging ? 'border-primary bg-primary-soft' : 'border-border'
	]}
	aria-label="Upload"
	ondragover={(e) => {
		e.preventDefault();
		dragging = true;
	}}
	ondragleave={() => (dragging = false)}
	ondrop={onDrop}
>
	<p class="text-sm font-medium">
		Drop DICOM folders here, or STL models, photos (JPEG, PNG, GIF, WebP, AVIF) and PDFs as
		individual files, or choose them.
	</p>
	<p class="mt-1 text-xs text-muted-foreground">
		DICOM files are recognized by content, so folders without file extensions work too. Photos and
		PDFs inside folders are skipped.
	</p>
	<div class="mt-4 flex gap-2 max-sm:*:flex-1">
		<Button disabled={running} onclick={() => folderInput.click()}>
			<FolderUpIcon />Choose folder
		</Button>
		<Button variant="soft" disabled={running} onclick={() => filesInput.click()}>
			<FilesIcon />Choose files
		</Button>
	</div>
	<input
		bind:this={folderInput}
		type="file"
		class="hidden"
		webkitdirectory
		multiple
		onchange={() => fromInput(folderInput)}
	/>
	<input
		bind:this={filesInput}
		type="file"
		class="hidden"
		multiple
		onchange={() => fromInput(filesInput)}
	/>

	{#if running || finished}
		<div class="mt-6" role="status">
			<div class="flex flex-wrap justify-between gap-x-4 text-sm">
				<span class="font-medium">
					{#if !running}Upload finished{:else if previews}Creating previews…{:else}Uploading…{/if}
				</span>
				<span class="tabular-nums">
					{#if running && previews}
						{previews.done} / {previews.total}
					{:else}
						{formatBytes(sentBytes)} / {formatBytes(totalBytes)} · {done} / {total}
						{total === 1 ? 'file' : 'files'}
					{/if}
				</span>
			</div>
			{#if running && previews}
				<Progress class="mt-2" value={previews.done} max={previews.total} />
			{:else}
				<Progress class="mt-2" value={sentBytes} max={Math.max(totalBytes, 1)} />
			{/if}
			<p class="mt-2 text-xs text-muted-foreground">
				{tally.added} added · {tally.duplicate} already present · {tally.skipped} skipped{#if tally.failed}
					· <span class="text-destructive">{tally.failed} failed</span>{/if}
			</p>
			{#if !running && previews?.failed}
				<p class="mt-2 text-xs text-muted-foreground">
					{previews.failed}
					{previews.failed === 1 ? 'preview' : 'previews'} could not be created. They are created when
					an admin opens the project.
				</p>
			{/if}
			{#if failure}<p class="mt-2 text-xs text-destructive" role="alert">{failure}</p>{/if}
		</div>
	{/if}
</section>
