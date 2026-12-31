<script lang="ts">
import ActionForm from '#lib/ui/ActionForm.svelte';
import Alert from '#lib/ui/Alert.svelte';
import AuthShell from '#lib/ui/AuthShell.svelte';
import Button from '#lib/ui/Button.svelte';
import Input from '#lib/ui/Input.svelte';
import type { ActionData } from './$types';

let { form }: { form: ActionData } = $props();
</script>

<AuthShell
	title="Buat admin pertama"
	subtitle="Langkah pertama menyiapkan instance Musang kamu. Halaman ini hanya aktif sebelum ada pengguna; sesudahnya pendaftaran hanya lewat undangan."
>
	<div aria-live="polite">
		{#if form?.error}
			<Alert tone="danger" class="mb-4">{form.error}</Alert>
		{/if}
	</div>
	<ActionForm class="flex flex-1 flex-col gap-4 md:flex-none">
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
				hint="Kode rahasia yang dibuat pengelola server saat instalasi."
			/>
			<div class="mt-auto pt-2 md:mt-2">
				<Button type="submit" disabled={pending} class="w-full">
					{pending ? 'Membuat admin…' : 'Buat admin'}
				</Button>
			</div>
		{/snippet}
	</ActionForm>
</AuthShell>
