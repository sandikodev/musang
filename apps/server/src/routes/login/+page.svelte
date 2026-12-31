<script lang="ts">
import mascotUrl from '@musang/brand/assets/mascot.svg';
import ActionForm from '#lib/ui/ActionForm.svelte';
import Alert from '#lib/ui/Alert.svelte';
import Button from '#lib/ui/Button.svelte';
import Card from '#lib/ui/Card.svelte';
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

<div class="mx-auto max-w-md">
	<div class="mb-5 text-center">
		<img src={mascotUrl} alt="" width="96" height="96" class="mx-auto size-24">
		<h1 class="mt-2 text-2xl font-extrabold tracking-tight">Masuk</h1>
		<p class="mt-1 text-sm text-fg-muted">
			Dashboard privat Musang Online — hanya untuk yang diundang.
		</p>
	</div>

	<Card>
		<div aria-live="polite">
			{#if form?.error}
				<Alert tone="danger" class="mb-4">{form.error}</Alert>
			{/if}
			{#if galatPasskey}
				<Alert tone="danger" class="mb-4">{galatPasskey}</Alert>
			{/if}
		</div>

		<Button disabled={sibuk} onclick={masukPasskey} class="w-full">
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
			Cara tercepat bila passkey sudah terdaftar untuk akunmu di perangkat ini. Belum punya? Pakai
			email di bawah, lalu daftarkan passkey di halaman Keamanan.
		</p>

		<p class="my-5 flex items-center gap-3 text-sm text-fg-muted" aria-hidden="true">
			<span class="h-px flex-1 bg-line"></span>
			atau dengan email
			<span class="h-px flex-1 bg-line"></span>
		</p>

		<ActionForm class="space-y-4">
			{#snippet children(pending)}
				<Input label="Email" name="email" type="email" required autocomplete="email" />
				<Input
					label="Kata sandi"
					name="password"
					type="password"
					required
					autocomplete="current-password"
				/>
				<details bind:open={totpOpen} class="rounded-xl ring-1 ring-line">
					<summary class="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">
						Punya kode TOTP? Isi di sini
					</summary>
					<div class="px-3 pb-3">
						<Input
							label="Kode TOTP dari aplikasi autentikator"
							name="totp"
							inputmode="numeric"
							autocomplete="one-time-code"
							hint="Hanya perlu bila TOTP aktif di akunmu. Kosongkan bila tidak."
						/>
					</div>
				</details>
				<Button type="submit" variant="secondary" disabled={pending} class="w-full">
					{pending ? 'Memeriksa…' : 'Masuk dengan email'}
				</Button>
			{/snippet}
		</ActionForm>
	</Card>
	<p class="mt-4 text-center text-xs text-fg-muted">
		Musang tidak pernah meminta kata sandi atau cookie akun Muse kamu.
	</p>
</div>
