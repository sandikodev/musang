<script lang="ts">
import '../app.css';
import type { Snippet } from 'svelte';

let { children, data }: { children: Snippet; data: { user: { email: string } | null } } = $props();
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pb-[env(safe-area-inset-bottom)]">
	<header class="flex items-center justify-between py-4">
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
	</header>
	<main class="flex-1 pb-10">
		{@render children()}
	</main>
</div>
