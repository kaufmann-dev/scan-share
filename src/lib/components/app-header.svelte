<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Logo from '#lib/components/logo.svelte';
	import SignOutButton from '#lib/components/sign-out-button.svelte';
	import ThemeToggle from '#lib/components/theme-toggle.svelte';
	import { Button } from '#lib/components/ui/button/index.js';

	let { role, accessUntil = null }: { role: 'admin' | 'viewer'; accessUntil?: Date | null } =
		$props();

	const links = [
		{ href: '/view', label: 'Viewer' },
		{ href: '/admin/projects', label: 'Projects' },
		{ href: '/admin/passcodes', label: 'Passcodes' }
	] as const;

	const until = $derived(
		accessUntil
			? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
					accessUntil
				)
			: null
	);
</script>

<header class="sticky top-0 z-20 shrink-0 bg-background">
	<div class="mx-auto flex w-full max-w-6xl items-center gap-2 px-4 py-3 md:px-6">
		<!-- On phones, the links of an admin need the space, and "Viewer" leads to the same page. -->
		<a
			href={resolve('view')}
			class={[
				'flex items-center gap-2 rounded-sm font-semibold',
				role === 'admin' ? 'mr-2 max-sm:hidden' : 'mr-auto'
			]}
		>
			<Logo class="size-6" />
			Scans
		</a>

		{#if role === 'admin'}
			<nav class="mr-auto -ml-2 flex min-w-0 gap-1 overflow-x-auto sm:ml-0" aria-label="Main">
				{#each links as link (link.href)}
					<Button
						variant="ghost"
						href={resolve(link.href)}
						aria-current={page.url.pathname.startsWith(link.href) ? 'page' : undefined}
						class="px-2 -outline-offset-2 aria-[current=page]:bg-muted aria-[current=page]:font-semibold aria-[current=page]:text-foreground sm:px-3"
					>
						{link.label}
					</Button>
				{/each}
			</nav>
		{/if}

		{#if until}
			<span class="mr-2 text-xs text-muted-foreground max-sm:hidden">Access until {until}</span>
		{/if}
		<ThemeToggle />
		<SignOutButton {role} />
	</div>
</header>
