<script lang="ts">
import logoUrl from '@musang/brand/assets/logo.svg';
import { authClient } from '#lib/auth-client';
import ActionForm from '#lib/ui/ActionForm.svelte';
import type { ActionData } from './$types';

let { form }: { form: ActionData } = $props();
let galatPasskey = $state('');
let sibuk = $state(false);
// Server memberi sinyal needTotp setelah kata sandi benar tapi TOTP aktif;
// sebelum itu status TOTP/passkey akun tidak diketahui dan tidak diklaim.
const needTotp = $derived(form !== null && 'needTotp' in form && form.needTotp === true);
let totpOpen = $state(false);
$effect(() => {
	if (needTotp) totpOpen = true;
});

const inputClass =
	'min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900';

async function masukPasskey() {
	sibuk = true;
	galatPasskey = '';
	try {
		const hasil = await authClient.signIn.passkey();
		if (hasil.error) {
			galatPasskey = 'Login passkey gagal atau dibatalkan.';
			return;
		}
		window.location.href = '/';
	} catch {
		galatPasskey = 'Perangkat ini tidak mendukung passkey.';
	} finally {
		sibuk = false;
	}
}
</script>

<div class="mb-6 flex items-center gap-3">
	<img src={logoUrl} alt="" width="56" height="56" class="size-14 rounded-2xl">
	<div>
		<h1 class="text-2xl font-bold">Masuk</h1>
		<p class="text-sm text-stone-500 dark:text-stone-400">
			Musang Online · dashboard privat, hanya untuk undangan.
		</p>
	</div>
</div>

{#if form?.error}
	<p
		role="alert"
		class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
	>
		{form.error}
	</p>
{/if}

<div class="space-y-2">
	<button
		type="button"
		disabled={sibuk}
		onclick={masukPasskey}
		class="min-h-11 w-full rounded-xl bg-teal-700 font-semibold text-white disabled:opacity-50"
	>
		{sibuk ? 'Memeriksa passkey…' : 'Masuk dengan passkey'}
	</button>
	<p class="text-center text-sm text-stone-500 dark:text-stone-400">
		Bila passkey sudah terdaftar untuk akunmu di perangkat ini.
	</p>
	{#if galatPasskey}
		<p
			role="alert"
			class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
		>
			{galatPasskey}
		</p>
	{/if}
</div>

<p
	class="my-5 flex items-center gap-3 text-sm text-stone-400 dark:text-stone-500"
	aria-hidden="true"
>
	<span class="h-px flex-1 bg-stone-200 dark:bg-stone-800"></span>
	atau dengan email
	<span class="h-px flex-1 bg-stone-200 dark:bg-stone-800"></span>
</p>

<ActionForm class="space-y-4">
	{#snippet children(pending)}
		<label class="block">
			<span class="mb-1 block text-sm font-medium">Email</span>
			<input name="email" type="email" required autocomplete="email" class={inputClass}>
		</label>
		<label class="block">
			<span class="mb-1 block text-sm font-medium">Kata sandi</span>
			<input
				name="password"
				type="password"
				required
				autocomplete="current-password"
				class={inputClass}
			>
		</label>
		<details bind:open={totpOpen} class="rounded-xl ring-1 ring-stone-200 dark:ring-stone-800">
			<summary class="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">
				Punya kode TOTP? Isi di sini
			</summary>
			<div class="px-3 pb-3">
				<label class="block">
					<span class="mb-1 block text-sm font-medium">Kode TOTP dari aplikasi autentikator</span>
					<input name="totp" inputmode="numeric" autocomplete="one-time-code" class={inputClass}>
				</label>
				<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
					Hanya perlu bila TOTP aktif di akunmu. Kosongkan bila tidak.
				</p>
			</div>
		</details>
		<button
			type="submit"
			disabled={pending}
			class="min-h-11 w-full rounded-xl bg-teal-700 font-semibold text-white disabled:opacity-50"
		>
			{pending ? 'Memeriksa…' : 'Masuk dengan email'}
		</button>
	{/snippet}
</ActionForm>
