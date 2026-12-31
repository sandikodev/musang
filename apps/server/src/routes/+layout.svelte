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
// Layar auth satu tugas memakai kerangka sendiri (AuthShell h-dvh),
// tanpa header/footer shell aplikasi.
const isAuth = $derived(path === '/login' || path === '/setup' || path.startsWith('/undangan/'));
// Navigasi sama, tiga form factor: bottom nav mobile (<768), rail ikon
// tablet (768-1024), sidebar desktop (>1024). Ikon + label, aria-current,
// target sentuh >= 48px di mobile/tablet.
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
const railClass = (aktif: boolean) =>
	`flex min-h-14 w-16 flex-col items-center justify-center gap-1 rounded-2xl text-[0.6875rem] ${
		aktif
			? 'bg-accent font-bold text-on-accent'
			: 'font-medium text-fg-muted hover:bg-sunken hover:text-fg'
	}`;
const sideClass = (aktif: boolean) =>
	`flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm ${
		aktif
			? 'bg-accent font-semibold text-on-accent'
			: 'font-medium text-fg-muted hover:bg-sunken hover:text-fg'
	}`;
const bottomClass = (aktif: boolean) =>
	`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs ${
		aktif ? 'font-bold text-accent-ink' : 'font-medium text-fg-muted'
	}`;
</script>

{#snippet navIcon(ikon: string, size: string)}
	<svg
		aria-hidden="true"
		viewBox="0 0 24 24"
		class={size}
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
	>
		<path d={ikon} />
	</svg>
{/snippet}

{#snippet logoutButton(className: string)}
	<ActionForm action="/logout">
		{#snippet children(pending)}
			<button class={className} type="submit" disabled={pending}>
				{pending ? 'Keluar…' : 'Keluar'}
			</button>
		{/snippet}
	</ActionForm>
{/snippet}

<a
	href="#konten"
	class="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:m-2 focus:flex focus:min-h-11 focus:items-center focus:rounded-full focus:bg-accent focus:px-4 focus:font-semibold focus:text-on-accent"
>
	Lewati ke konten
</a>

{#if isAuth}
	{@render children()}
{:else}
	{#if data.user}
		<!-- Tablet: rail ikon 80px -->
		<nav
			aria-label="Utama"
			class="fixed inset-y-0 left-0 z-20 hidden w-20 flex-col items-center gap-2 border-r border-line bg-raised py-4 md:flex lg:hidden"
		>
			<a
				href="/"
				aria-label="Musang Online — beranda"
				class="mb-3 flex size-12 items-center justify-center"
			>
				<img src={logoUrl} alt="" width="40" height="40" class="size-10 rounded-[24%]">
				<span class="sr-only">Musang Online — beranda</span>
			</a>
			{#each navItems as item (item.href)}
				<a
					href={item.href}
					aria-current={path === item.href ? 'page' : undefined}
					class={railClass(path === item.href)}
				>
					{@render navIcon(item.ikon, 'size-6')}
					{item.label}
				</a>
			{/each}
			<div class="mt-auto">
				{@render logoutButton(
					'flex min-h-12 w-16 items-center justify-center rounded-2xl text-[0.6875rem] font-medium text-fg-muted hover:bg-sunken hover:text-fg disabled:opacity-50'
				)}
			</div>
		</nav>

		<!-- Desktop: sidebar penuh -->
		<nav
			aria-label="Utama"
			class="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col gap-1 border-r border-line bg-raised px-4 py-5 lg:flex"
		>
			<a
				href="/"
				class="mb-5 flex min-h-11 items-center gap-2.5 px-2 text-lg font-bold tracking-tight"
				aria-label="Musang Online — beranda"
			>
				<img src={logoUrl} alt="" width="36" height="36" class="size-9 rounded-[24%]">
				<span>Musang Online</span>
			</a>
			{#each navItems as item (item.href)}
				<a
					href={item.href}
					aria-current={path === item.href ? 'page' : undefined}
					class={sideClass(path === item.href)}
				>
					{@render navIcon(item.ikon, 'size-5')}
					{item.label}
				</a>
			{/each}
			<div class="mt-auto border-t border-line pt-3">
				<p class="truncate px-3.5 pb-1 text-xs text-fg-muted" title={data.user.email}>
					{data.user.email}
				</p>
				{@render logoutButton(
					'flex min-h-11 w-full items-center rounded-xl px-3.5 text-sm font-medium text-fg-muted hover:bg-sunken hover:text-fg disabled:opacity-50'
				)}
			</div>
		</nav>
	{/if}

	<div class="flex min-h-dvh flex-col md:pl-20 lg:pl-60">
		<header
			class="sticky top-0 z-10 border-b border-line/60 bg-surface/95 px-4 backdrop-blur md:hidden"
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
					{@render logoutButton(
						'min-h-11 rounded-full px-3 text-sm font-medium text-fg-muted underline-offset-4 hover:text-fg hover:underline disabled:opacity-50'
					)}
				{/if}
			</div>
		</header>
		<main
			id="konten"
			class="mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-28 sm:px-6 md:py-7 md:pb-12 lg:px-10"
		>
			{@render children()}
		</main>
		<footer class="hidden pb-8 text-center text-xs text-fg-muted lg:block">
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
						{@render navIcon(item.ikon, 'size-5')}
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
{/if}
