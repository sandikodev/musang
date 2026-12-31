<script lang="ts">
import mascotUrl from '@musang/brand/assets/mascot.svg';
import ActionForm from '#lib/ui/ActionForm.svelte';
import Alert from '#lib/ui/Alert.svelte';
import Button from '#lib/ui/Button.svelte';
import Card from '#lib/ui/Card.svelte';
import Input from '#lib/ui/Input.svelte';
import type { ActionData } from './$types';

let { form }: { form: ActionData } = $props();
</script>

<div class="mx-auto max-w-md">
	<div class="mb-5 text-center">
		<img src={mascotUrl} alt="" width="96" height="96" class="mx-auto size-24">
		<h1 class="mt-2 text-2xl font-extrabold tracking-tight">Buat admin pertama</h1>
		<p class="mt-1 text-sm text-fg-muted">
			Langkah pertama menyiapkan instance Musang kamu. Halaman ini hanya aktif sebelum ada pengguna;
			sesudahnya pendaftaran hanya lewat undangan.
		</p>
	</div>

	<Card>
		<div aria-live="polite">
			{#if form?.error}
				<Alert tone="danger" class="mb-4">{form.error}</Alert>
			{/if}
		</div>
		<ActionForm class="space-y-4">
			{#snippet children(pending)}
				<Input label="Nama" name="name" required autocomplete="name" />
				<Input label="Email" name="email" type="email" required autocomplete="email" />
				<Input
					label="Kata sandi"
					name="password"
					type="password"
					required
					minlength={12}
					autocomplete="new-password"
					hint="Minimal 12 karakter."
				/>
				<Input
					label="Token setup"
					name="setupToken"
					type="password"
					required
					hint="Kode rahasia yang dibuat pengelola server saat instalasi. Tanyakan ke pengelola bila kamu tidak memegangnya."
				/>
				<Button type="submit" disabled={pending} class="w-full">
					{pending ? 'Membuat admin…' : 'Buat admin'}
				</Button>
			{/snippet}
		</ActionForm>
	</Card>
</div>
