<script lang="ts">
	import { enhance } from '$app/forms';
	import { SvelteSet } from 'svelte/reactivity';
	import type { CatalogProject } from '#lib/catalog.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { itemKindLabel } from '#lib/item-kind.js';
	import { scrollEdges } from '#lib/scroll-edges.js';
	import { formatDicomDate } from '#lib/sr.js';

	let {
		catalog,
		passcode,
		onCancel,
		onSaved
	}: {
		catalog: CatalogProject[];
		passcode: {
			id: string;
			label: string;
			code: string;
			expiresAt: Date;
			allowDownload: boolean;
			itemIds: string[];
		} | null;
		onCancel: () => void;
		onSaved: () => void;
	} = $props();

	const DAY = 24 * 60 * 60 * 1000;

	function toLocalInput(date: Date): string {
		const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
		return local.toISOString().slice(0, 16);
	}

	// The form is created fresh for each passcode being edited, so the props are read once.
	const initial = (() => passcode)();
	let label = $state(initial?.label ?? '');
	let code = $state(initial?.code ?? '');
	let allowDownload = $state(initial?.allowDownload ?? false);
	let expiresLocal = $state(toLocalInput(initial?.expiresAt ?? new Date(Date.now() + 30 * DAY)));
	const selected = new SvelteSet<string>(initial?.itemIds ?? []);
	let error = $state('');
	let saving = $state(false);

	const expiresIso = $derived.by(() => {
		const date = new Date(expiresLocal);
		return Number.isNaN(date.getTime()) ? '' : date.toISOString();
	});
	const allIds = $derived(
		catalog.flatMap((p) => p.studies.flatMap((s) => s.items.map((i) => i.id)))
	);

	function projectIds(project: CatalogProject): string[] {
		return project.studies.flatMap((s) => s.items.map((i) => i.id));
	}

	function setAll(ids: string[], checked: boolean) {
		for (const id of ids) {
			if (checked) selected.add(id);
			else selected.delete(id);
		}
	}

	function checkState(ids: string[]) {
		const count = ids.filter((id) => selected.has(id)).length;
		return {
			checked: count > 0 && count === ids.length,
			indeterminate: count > 0 && count < ids.length
		};
	}
</script>

<form
	method="POST"
	action="?/save"
	class="flex min-h-0 flex-1 flex-col gap-5"
	use:enhance={() => {
		saving = true;
		error = '';
		return async ({ result, update }) => {
			saving = false;
			if (result.type === 'failure') {
				error = String(result.data?.message ?? 'Could not save the passcode.');
				return;
			}
			await update();
			onSaved();
		};
	}}
>
	{#if passcode}<input type="hidden" name="id" value={passcode.id} />{/if}
	<input type="hidden" name="expiresAt" value={expiresIso} />
	<input type="hidden" name="allowDownload" value={allowDownload ? 'on' : ''} />
	{#each selected as id (id)}<input type="hidden" name="itemId" value={id} />{/each}

	<!-- The scroll area reaches into the padding of the dialog, so that focus outlines are not cut off. -->
	<div
		class="scroll-edges relative -mx-2 min-h-0 flex-1 overflow-y-auto px-2"
		{@attach scrollEdges}
	>
		<div class="flex flex-col gap-5 py-1">
			<div class="flex flex-col gap-2">
				<Label for="passcode-label">Label</Label>
				<Input
					id="passcode-label"
					name="label"
					bind:value={label}
					placeholder="e.g. Dr. Müller, orthopedics"
					required
				/>
			</div>
			<div class="flex flex-col gap-2">
				<Label for="passcode-code">Code</Label>
				<Input
					id="passcode-code"
					name="code"
					bind:value={code}
					required
					minlength={6}
					autocomplete="off"
					autocapitalize="characters"
					spellcheck={false}
					class="font-mono tracking-widest uppercase"
					aria-describedby="passcode-code-hint"
				/>
				<p id="passcode-code-hint" class="text-xs text-muted-foreground">
					At least 6 letters or digits. Case, spaces and dashes are ignored.
				</p>
			</div>
			<div class="flex flex-col gap-2">
				<Label for="passcode-expiry">Expires</Label>
				<div class="flex flex-wrap gap-2">
					<Input
						id="passcode-expiry"
						type="datetime-local"
						class="appearance-none sm:w-auto sm:flex-1 [&::-webkit-date-and-time-value]:text-left"
						bind:value={expiresLocal}
						required
					/>
					{#each [7, 30, 90] as days (days)}
						<Button
							variant="soft"
							class="max-sm:flex-1"
							onclick={() => (expiresLocal = toLocalInput(new Date(Date.now() + days * DAY)))}
						>
							{days} days
						</Button>
					{/each}
				</div>
			</div>
			<div class="flex items-start gap-2">
				<Checkbox
					id="passcode-downloads"
					bind:checked={allowDownload}
					aria-describedby="passcode-downloads-hint"
				/>
				<div class="flex flex-col gap-1">
					<Label for="passcode-downloads">Allow downloads</Label>
					<p id="passcode-downloads-hint" class="text-xs text-muted-foreground">
						Shows download buttons for the shared items.
					</p>
				</div>
			</div>

			<fieldset class="mt-3 min-w-0">
				<legend class="sr-only">Shared items</legend>
				<div class="flex items-center justify-between gap-4">
					<span class="text-base font-semibold">Shared items ({selected.size})</span>
					<label class="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
						Select all
						<Checkbox
							{...checkState(allIds)}
							onCheckedChange={(checked) => setAll(allIds, checked)}
							disabled={allIds.length === 0}
						/>
					</label>
				</div>
				{#if catalog.length === 0}
					<p class="mt-3 text-muted-foreground">Upload files to a project first.</p>
				{/if}
				{#each catalog as project (project.id)}
					{@const ids = projectIds(project)}
					<div class="mt-3">
						<label class="flex min-h-8 items-center gap-2 font-semibold pointer-coarse:min-h-11">
							<Checkbox {...checkState(ids)} onCheckedChange={(checked) => setAll(ids, checked)} />
							<span class="min-w-0 truncate">{project.name}</span>
						</label>
						{#each project.studies as study (study.key)}
							<p class="mt-2 ml-6 text-xs text-muted-foreground">
								{[formatDicomDate(study.date), study.description].filter(Boolean).join(' · ') ||
									'Study'}
							</p>
							<ul class="ml-6">
								{#each study.items as item (item.id)}
									<li>
										<label class="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
											<Checkbox
												checked={selected.has(item.id)}
												onCheckedChange={(checked) => setAll([item.id], checked)}
											/>
											<span class="min-w-0 flex-1 truncate">{item.label}</span>
											<span class="shrink-0 text-xs text-muted-foreground">
												{itemKindLabel(item)}
											</span>
										</label>
									</li>
								{/each}
							</ul>
						{/each}
					</div>
				{/each}
			</fieldset>
		</div>
	</div>

	<div class="flex flex-wrap items-center justify-end gap-2">
		{#if error}<p class="mr-auto text-xs text-destructive" role="alert">{error}</p>{/if}
		<Button variant="secondary" onclick={onCancel}>Cancel</Button>
		<Button type="submit" disabled={saving || !expiresIso}>
			{passcode ? 'Save changes' : 'Create passcode'}
		</Button>
	</div>
</form>
