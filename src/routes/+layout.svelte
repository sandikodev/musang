<script lang="ts">
import '../app.css';
import type { Snippet } from 'svelte';

let {
	children,
	data
}: { children: Snippet; data: { user: { email: string; role: string } | null } } = $props();
const navClass =
	'flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-stone-600 underline-offset-4 hover:underline dark:text-stone-300';
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pb-[env(safe-area-inset-bottom)]">
	<header class="py-4">
		<div class="flex items-center justify-between">
			<a href="/" class="text-lg font-bold tracking-tight">Pantau Akun Muse</a>
			{#if data.user}
				<form method="POST" action="/logout">
					<button
						class="min-h-11 rounded-full px-3 text-sm text-stone-500 underline-offset-4 hover:underline"
						type="submit"
					>
						Keluar
					</button>
				</form>
			{/if}
		</div>
		{#if data.user}
			<nav aria-label="Utama" class="mt-1 flex flex-wrap">
				<a href="/" class={navClass}>Akun</a>
				{#if data.user.role === 'admin'}
					<a href="/admin" class={navClass}>Admin</a>
				{/if}
				<a href="/keamanan" class={navClass}>Keamanan</a>
			</nav>
		{/if}
	</header>
	<main class="flex-1 pb-10">
		{@render children()}
	</main>
</div>
