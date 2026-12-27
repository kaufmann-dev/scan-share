<script lang="ts">
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import { authClient } from '#lib/auth-client.js';
	import { Button } from '#lib/components/ui/button/index.js';

	let { role }: { role: 'admin' | 'viewer' } = $props();

	let pending = $state(false);

	async function adminSignOut() {
		pending = true;
		// Ends the local session and redirects through the provider's end-session endpoint.
		await authClient.signOut({ callbackURL: '/' });
	}
</script>

{#snippet label()}
	<LogOutIcon class="size-4.5 sm:size-4" /><span class="max-sm:sr-only">Sign out</span>
{/snippet}

{#if role === 'admin'}
	<Button variant="secondary" class="max-sm:px-3" disabled={pending} onclick={adminSignOut}>
		{@render label()}
	</Button>
{:else}
	<form method="POST" action="/logout">
		<Button type="submit" variant="secondary" class="max-sm:px-3">{@render label()}</Button>
	</form>
{/if}
