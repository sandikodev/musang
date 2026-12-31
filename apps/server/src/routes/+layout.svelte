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

const path = $derived(page.url.pathname);
// Navigasi utama yang sama untuk topbar desktop dan bottom nav mobile:
// ikon + label, aria-current, target sentuh >= 44px.
const navItems = $derived([
	{ href: '/', label: 'Akun', ikon: 'M12 21a9 9 0 1 1 9-9M12 12l5-5M12 3v3m9 6h-3' },
	...(data.user?.role === 'admin'
		? [
				{
					href: '/admin',
					label: 'Admin',
					ikon: 'M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18v3h3l5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7Z'
				}
			]
		: []),
	{
		href: '/keamanan',
		label: 'Keamanan',
		ikon: 'M7 11V8a5 5 0 0 1 10 0v3m-12 0h14v10H5V11Zm7 4v3'
	}
] as const);
const topClass = (aktif: boolean) =>
	`flex min-h-11 items-center gap-2 rounded-full px-3.5 text-sm ${
		aktif
			? 'bg-accent font-semibold text-on-accent'
			: 'font-medium text-fg-muted hover:bg-sunken hover:text-fg'
	}`;
const bottomClass = (aktif: boolean) =>
	`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs ${
		aktif ? 'font-bold text-accent-ink' : 'font-medium text-fg-muted'
	}`;
</script>

<a
	href="#konten"
	class="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:m-2 focus:flex focus:min-h-11 focus:items-center focus:rounded-full focus:bg-accent focus:px-4 focus:font-semibold focus:text-on-accent"
>
	Lewati ke konten
</a>
<div
	class="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 sm:px-6 md:max-w-4xl lg:max-w-6xl"
>
	<header
		class="sticky top-0 z-10 -mx-4 border-b border-line/60 bg-surface/95 px-4 backdrop-blur sm:-mx-6 sm:px-6"
	>
		<div class="flex min-h-16 items-center justify-between gap-3">
			<a
				href="/"
				class="flex min-h-11 items-center gap-2.5 text-lg font-bold tracking-tight"
				aria-label="Musang Online — beranda"
			>
				<img src={logoUrl} alt="" width="36" height="36" class="size-9 rounded-[24%]">
				<span>Musang Online</span>
			</a>
			{#if data.user}
				<nav aria-label="Utama" class="hidden items-center gap-1 md:flex">
					{#each navItems as item (item.href)}
						<a
							href={item.href}
							aria-current={path === item.href ? 'page' : undefined}
							class={topClass(path === item.href)}
						>
							<svg
								aria-hidden="true"
								viewBox="0 0 24 24"
								class="size-4"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d={item.ikon} />
							</svg>
							{item.label}
						</a>
					{/each}
				</nav>
				<ActionForm action="/logout">
					{#snippet children(pending)}
						<button
							class="min-h-11 rounded-full px-3 text-sm font-medium text-fg-muted underline-offset-4 hover:text-fg hover:underline disabled:opacity-50"
							type="submit"
							disabled={pending}
						>
							{pending ? 'Keluar…' : 'Keluar'}
						</button>
					{/snippet}
				</ActionForm>
			{/if}
		</div>
	</header>
	<main id="konten" class="flex-1 py-5 pb-28 sm:py-7 md:pb-12">
		{@render children()}
	</main>
	<footer class="hidden pb-8 text-center text-xs text-fg-muted md:block">
		Musang Online oleh sandikodev · penjaga malam kuota Muse kamu
	</footer>
</div>

{#if data.user}
	<nav
		aria-label="Utama"
		class="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-raised/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
	>
		<div class="mx-auto flex max-w-md gap-1 px-2 pt-1">
			{#each navItems as item (item.href)}
				<a
					href={item.href}
					aria-current={path === item.href ? 'page' : undefined}
					class={bottomClass(path === item.href)}
				>
					<svg
						aria-hidden="true"
						viewBox="0 0 24 24"
						class="size-5"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d={item.ikon} />
					</svg>
					{item.label}
					<span
						aria-hidden="true"
						class="h-1 w-6 rounded-full {path === item.href ? 'bg-accent' : 'bg-transparent'}"
					></span>
				</a>
			{/each}
		</div>
	</nav>
{/if}
