<script lang="ts">
import ActionForm from '#lib/ui/ActionForm.svelte';
import Alert from '#lib/ui/Alert.svelte';
import Button from '#lib/ui/Button.svelte';
import Input from '#lib/ui/Input.svelte';
import type { ActionData } from './$types';

let { form }: { form: ActionData } = $props();
</script>

<h1 class="mb-1 text-2xl font-bold">Buat admin pertama</h1>
<p class="mb-6 text-sm text-fg-muted">
	Halaman ini hanya aktif sebelum ada pengguna. Token setup ada di env server (SETUP_TOKEN).
</p>

{#if form?.error}
	<Alert tone="danger" class="mb-4">{form.error}</Alert>
{/if}

<ActionForm class="space-y-4">
	{#snippet children(pending)}
		<Input label="Nama" name="name" required autocomplete="name" />
		<Input label="Email" name="email" type="email" required autocomplete="email" />
		<Input
			label="Kata sandi (minimal 12 karakter)"
			name="password"
			type="password"
			required
			minlength={12}
			autocomplete="new-password"
		/>
		<Input label="Token setup" name="setupToken" type="password" required />
		<Button type="submit" disabled={pending} class="w-full">
			{pending ? 'Membuat admin…' : 'Buat admin'}
		</Button>
	{/snippet}
</ActionForm>
