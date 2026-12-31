<script lang="ts">
import mascotUrl from '@musang/brand/assets/mascot.svg';
import ActionForm from '#lib/ui/ActionForm.svelte';
import Alert from '#lib/ui/Alert.svelte';
import Button from '#lib/ui/Button.svelte';
import Card from '#lib/ui/Card.svelte';
import Input from '#lib/ui/Input.svelte';
import type { ActionData, PageData } from './$types';

let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<div class="mx-auto max-w-md">
	<div class="mb-5 text-center">
		<img src={mascotUrl} alt="" width="96" height="96" class="mx-auto size-24">
		<h1 class="mt-2 text-2xl font-extrabold tracking-tight">Terima undangan</h1>
		<p class="mt-1 text-sm text-fg-muted">
			Kamu diundang bergabung ke Musang Online sebagai
			<strong class="text-fg">{data.email}</strong>.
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
				<Input
					label="Kata sandi"
					name="password"
					type="password"
					required
					minlength={12}
					autocomplete="new-password"
					hint="Minimal 12 karakter. Setelah masuk, kamu bisa menambah passkey di halaman Keamanan."
				/>
				<Button type="submit" disabled={pending} class="w-full">
					{pending ? 'Membuat akun…' : 'Buat akun'}
				</Button>
			{/snippet}
		</ActionForm>
	</Card>
</div>
