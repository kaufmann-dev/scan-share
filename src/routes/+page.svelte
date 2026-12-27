<script lang="ts">
	import { enhance } from '$app/forms';
	import { authClient, OIDC_PROVIDER_ID } from '#lib/auth-client.js';
	import LegalLinks from '#lib/components/legal-links.svelte';
	import Logo from '#lib/components/logo.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let submitting = $state(false);
	let redirecting = $state(false);
	let adminError = $state('');

	async function adminSignIn() {
		redirecting = true;
		adminError = '';
		const { error } = await authClient.signIn.social({
			provider: OIDC_PROVIDER_ID,
			callbackURL: data.returnTo,
			errorCallbackURL: '/?error=oidc'
		});
		if (error) {
			redirecting = false;
			adminError = 'Admin sign-in is unavailable right now.';
		}
	}
</script>

<main class="mx-auto flex min-h-dvh w-full max-w-88 flex-col justify-center px-4 py-12">
	<Logo class="mb-6 size-10" />
	<h1 class="text-2xl font-semibold">Scans</h1>
	<p class="mt-2 text-sm text-muted-foreground">Enter the passcode you received.</p>

	<form
		method="POST"
		class="mt-6 flex flex-col gap-2"
		use:enhance={() => {
			submitting = true;
			return async ({ update }) => {
				await update();
				submitting = false;
			};
		}}
	>
		<Label for="code">Passcode</Label>
		<Input
			id="code"
			name="code"
			required
			autocomplete="off"
			autocapitalize="characters"
			spellcheck={false}
			class="font-mono tracking-widest uppercase"
			aria-invalid={form?.message ? 'true' : undefined}
			aria-describedby={form?.message ? 'code-error' : undefined}
		/>
		{#if form?.message}
			<p id="code-error" class="text-xs text-destructive" role="alert">{form.message}</p>
		{/if}
		<Button type="submit" class="mt-2" disabled={submitting}>
			{#if submitting}<Spinner />{/if}
			View scans
		</Button>
	</form>

	<Button variant="secondary" class="mt-2" disabled={redirecting} onclick={adminSignIn}>
		{#if redirecting}<Spinner />{/if}
		Admin sign in
	</Button>
	{#if adminError || data.oidcError}
		<p class="mt-2 text-xs text-destructive" role="alert">
			{adminError || 'Admin sign-in failed. Try again.'}
		</p>
	{/if}

	<LegalLinks class="mt-10" />
</main>
