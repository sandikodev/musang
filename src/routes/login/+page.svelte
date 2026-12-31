<script lang="ts">
import type { ActionData } from './$types';

let { form }: { form: ActionData } = $props();
</script>

<h1 class="mb-1 text-2xl font-bold">Masuk</h1>
<p class="mb-6 text-sm text-stone-500 dark:text-stone-400">
	Dashboard ini privat, hanya untuk undangan.
</p>

{#if form?.error}
	<p
		class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
	>
		{form.error}
	</p>
{/if}

<form method="POST" class="space-y-4">
	<label class="block">
		<span class="mb-1 block text-sm font-medium">Email</span>
		<input
			name="email"
			type="email"
			required
			autocomplete="email"
			class="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900"
		>
	</label>
	<label class="block">
		<span class="mb-1 block text-sm font-medium">Kata sandi</span>
		<input
			name="password"
			type="password"
			required
			autocomplete="current-password"
			class="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900"
		>
	</label>
	<label class="block">
		<span class="mb-1 block text-sm font-medium">Kode TOTP (bila aktif)</span>
		<input
			name="totp"
			inputmode="numeric"
			autocomplete="one-time-code"
			class="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900"
		>
	</label>
	<button type="submit" class="min-h-11 w-full rounded-xl bg-teal-700 font-semibold text-white">
		Masuk
	</button>
</form>
