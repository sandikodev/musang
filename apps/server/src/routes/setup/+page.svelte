<script lang="ts">
import ActionForm from '#lib/ui/ActionForm.svelte';
import type { ActionData } from './$types';

let { form }: { form: ActionData } = $props();
</script>

<h1 class="mb-1 text-2xl font-bold">Buat admin pertama</h1>
<p class="mb-6 text-sm text-stone-500 dark:text-stone-400">
	Halaman ini hanya aktif sebelum ada pengguna. Token setup ada di env server (SETUP_TOKEN).
</p>

{#if form?.error}
	<p
		role="alert"
		class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
	>
		{form.error}
	</p>
{/if}

<ActionForm class="space-y-4">
	{#snippet children(pending)}
		<label class="block">
			<span class="mb-1 block text-sm font-medium">Nama</span>
			<input
				name="name"
				required
				autocomplete="name"
				class="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900"
			>
		</label>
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
			<span class="mb-1 block text-sm font-medium">Kata sandi (minimal 12 karakter)</span>
			<input
				name="password"
				type="password"
				required
				minlength="12"
				autocomplete="new-password"
				class="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900"
			>
		</label>
		<label class="block">
			<span class="mb-1 block text-sm font-medium">Token setup</span>
			<input
				name="setupToken"
				type="password"
				required
				class="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900"
			>
		</label>
		<button
			type="submit"
			disabled={pending}
			class="min-h-11 w-full rounded-xl bg-teal-700 font-semibold text-white disabled:opacity-50"
		>
			{pending ? 'Membuat admin…' : 'Buat admin'}
		</button>
	{/snippet}
</ActionForm>
