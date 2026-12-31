<script lang="ts">
import '../app.css';
import logoUrl from '@musang/brand/assets/logo.svg';
import type { Snippet } from 'svelte';
import ActionForm from '#lib/ui/ActionForm.svelte';
import { page } from '$app/state';

let {
	children,
	data
}: { children: Snippet; data: { user: { email: string; role: string } | null } } = $props();

const navClass = (aktif: boolean) =>
	`flex min-h-11 items-center rounded-full px-3 text-sm underline-offset-4 hover:underline ${
		aktif
			? 'font-bold text-teal-800 underline dark:text-teal-200'
			: 'font-medium text-stone-600 dark:text-stone-300'
	}`;
const path = $derived(page.url.pathname);
</script>

<a
	href="#konten"
	class="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:rounded-full focus:bg-teal-700 focus:px-4 focus:py-2 focus:font-semibold focus:text-white"
>
	Lewati ke konten
</a>
<div class="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pb-[env(safe-area-inset-bottom)]">
	<header class="py-4">
		<div class="flex items-center justify-between">
			<a href="/" class="flex min-h-11 items-center gap-2 text-lg font-bold tracking-tight">
				<img src={logoUrl} alt="" width="32" height="32" class="size-8 rounded-lg">
				Musang Online
			</a>
			{#if data.user}
				<ActionForm action="/logout">
					{#snippet children(pending)}
						<button
							class="min-h-11 rounded-full px-3 text-sm text-stone-500 underline-offset-4 hover:underline disabled:opacity-50 dark:text-stone-400"
							type="submit"
							disabled={pending}
						>
							{pending ? 'Keluar…' : 'Keluar'}
						</button>
					{/snippet}
				</ActionForm>
			{/if}
		</div>
		{#if data.user}
			<nav aria-label="Utama" class="mt-1 flex flex-wrap">
				<a href="/" aria-current={path === '/' ? 'page' : undefined} class={navClass(path === '/')}>
					Akun
				</a>
				{#if data.user.role === 'admin'}
					<a
						href="/admin"
						aria-current={path === '/admin' ? 'page' : undefined}
						class={navClass(path === '/admin')}
					>
						Admin
					</a>
				{/if}
				<a
					href="/keamanan"
					aria-current={path === '/keamanan' ? 'page' : undefined}
					class={navClass(path === '/keamanan')}
				>
					Keamanan
				</a>
			</nav>
		{/if}
	</header>
	<main id="konten" class="flex-1 pb-10">
		{@render children()}
	</main>
</div>
