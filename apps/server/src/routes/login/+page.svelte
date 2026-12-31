<script lang="ts">
import ActionForm from '#lib/ui/ActionForm.svelte';
import Alert from '#lib/ui/Alert.svelte';
import AuthShell from '#lib/ui/AuthShell.svelte';
import Button from '#lib/ui/Button.svelte';
import Input from '#lib/ui/Input.svelte';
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

async function masukPasskey() {
	sibuk = true;
	galatPasskey = '';
	try {
		// Klien Better Auth dimuat malas: halaman login tidak memikulnya di awal.
		const { authClient } = await import('#lib/auth-client');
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

<AuthShell title="Masuk" subtitle="Masuk dengan email dan kata sandi pemilik instance ini.">
	<div aria-live="polite">
		{#if form?.error}
			<Alert tone="danger" class="mb-4">{form.error}</Alert>
		{/if}
		{#if galatPasskey}
			<Alert tone="danger" class="mb-4">{galatPasskey}</Alert>
		{/if}
	</div>

	<ActionForm class="flex flex-col gap-4">
		{#snippet children(pending)}
			<Input label="Email" name="email" type="email" required autocomplete="email" />
			<Input
				label="Kata sandi"
				name="password"
				type="password"
				required
				autocomplete="current-password"
			/>
			{#if totpOpen}
				<Input
					id="kode-totp"
					label="Kode TOTP dari aplikasi autentikator"
					name="totp"
					inputmode="numeric"
					autocomplete="one-time-code"
					hint="Hanya perlu bila TOTP aktif di akunmu."
				/>
			{:else}
				<button
					type="button"
					class="flex min-h-12 items-center text-left text-sm font-medium text-accent-ink underline-offset-4 hover:underline"
					aria-expanded={totpOpen}
					aria-controls="kode-totp"
					onclick={() => (totpOpen = true)}
				>
					Punya kode TOTP? Isi di sini
				</button>
			{/if}
			<Button type="submit" disabled={sibuk} busy={pending} class="w-full">
				{pending ? 'Memeriksa…' : 'Masuk'}
			</Button>
		{/snippet}
	</ActionForm>

	<p class="my-5 flex items-center gap-3 text-sm text-fg-muted" aria-hidden="true">
		<span class="h-px flex-1 bg-line"></span>
		cara lain
		<span class="h-px flex-1 bg-line"></span>
	</p>

	<div class="mt-auto md:mt-0">
		<Button variant="secondary" busy={sibuk} onclick={masukPasskey} class="w-full">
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
				<path d="M7 11V8a5 5 0 0 1 10 0v3m-12 0h14v10H5V11Zm7 4v3" />
			</svg>
			{sibuk ? 'Memeriksa passkey…' : 'Masuk dengan passkey'}
		</Button>
		<p class="mt-2 text-center text-sm text-fg-muted">
			Opsi tambahan bila passkey sudah terdaftar di perangkat ini. Daftarkan di halaman Keamanan
			setelah masuk.
		</p>
	</div>

	{#snippet footer()}
		Musang tidak pernah meminta kata sandi atau cookie akun Muse kamu.
	{/snippet}
</AuthShell>
