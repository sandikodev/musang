<script lang="ts">
import ActionForm from '#lib/ui/ActionForm.svelte';
import type { ActionData, PageData } from './$types';

let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<h1 class="mb-1 text-2xl font-bold">Terima undangan</h1>
<p class="mb-6 text-sm text-stone-500 dark:text-stone-400">Undangan untuk {data.email}.</p>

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
		<button
			type="submit"
			disabled={pending}
			class="min-h-11 w-full rounded-xl bg-teal-700 font-semibold text-white disabled:opacity-50"
		>
			{pending ? 'Membuat akun…' : 'Buat akun'}
		</button>
	{/snippet}
</ActionForm>
