<script lang="ts">
import logoUrl from '@musang/brand/assets/logo.svg';
import mascotUrl from '@musang/brand/assets/mascot.svg';
import type { Snippet } from 'svelte';

/**
 * Kerangka layar auth satu tugas, tiga form factor:
 * - Mobile (<768): layar penuh h-dvh, form tanpa card, brand ringkas di
 *   atas, CTA utama di zona ibu jari bawah (diatur halaman lewat mt-auto).
 * - Tablet (768-1024): split panel brand ~40% + kolom form tanpa card.
 * - Desktop (>1024): split screen panel brand besar + kolom form sempit.
 * Card tidak dipakai: latar layar adalah permukaannya.
 */
let {
	title,
	subtitle,
	children,
	footer
}: { title: string; subtitle: string; children: Snippet; footer?: Snippet } = $props();
</script>

<div class="grid h-dvh overflow-hidden md:grid-cols-[40%_1fr] lg:grid-cols-[45%_1fr]">
	<aside
		class="relative hidden flex-col justify-between overflow-hidden bg-panel p-10 text-on-panel md:flex"
		aria-hidden="true"
	>
		<div class="flex items-center gap-3 text-lg font-bold tracking-tight">
			<img src={logoUrl} alt="" width="40" height="40" class="size-10 rounded-[24%]">
			<span>Musang Online</span>
		</div>
		<img src={mascotUrl} alt="" width="256" height="256" class="mx-auto size-52 lg:size-64">
		<div>
			<p class="text-2xl font-extrabold tracking-tight lg:text-3xl">Muse you musti liat.</p>
			<p class="mt-2 max-w-sm text-sm text-on-panel/80">
				Penjaga malam kuota banyak akun Muse: siapa paling siap, siapa menipis, dan kapan resetnya,
				dalam satu pandangan.
			</p>
		</div>
	</aside>

	<main
		id="konten"
		class="flex min-h-0 flex-col overflow-y-auto px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-8 md:justify-center md:px-10 lg:px-16"
	>
		<div class="mx-auto flex min-h-full w-full max-w-md flex-col md:min-h-0">
			<div class="auth-brand-row flex items-center gap-2.5 md:hidden">
				<img src={logoUrl} alt="" width="40" height="40" class="size-10 rounded-[24%]">
				<span class="text-lg font-bold tracking-tight">Musang Online</span>
				<img src={mascotUrl} alt="" width="48" height="48" class="ml-auto size-12">
			</div>
			<h1 class="mt-6 text-3xl font-extrabold tracking-tight md:mt-0">{title}</h1>
			<p class="auth-subtitle mt-2 text-sm text-fg-muted">{subtitle}</p>
			<div class="mt-6 flex flex-1 flex-col md:flex-none">
				{@render children()}
			</div>
			{#if footer}
				<div class="mt-5 text-center text-xs text-fg-muted">
					{@render footer()}
				</div>
			{/if}
		</div>
	</main>
</div>
