<script lang="ts">
import ActionForm from '#lib/ui/ActionForm.svelte';
import Alert from '#lib/ui/Alert.svelte';
import Button from '#lib/ui/Button.svelte';
import Input from '#lib/ui/Input.svelte';
import type { ActionData, PageData } from './$types';

let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<h1 class="mb-1 text-2xl font-bold">Terima undangan</h1>
<p class="mb-6 text-sm text-fg-muted">Undangan untuk {data.email}.</p>

{#if form?.error}
	<Alert tone="danger" class="mb-4">{form.error}</Alert>
{/if}

<ActionForm class="space-y-4">
	{#snippet children(pending)}
		<Input label="Nama" name="name" required autocomplete="name" />
		<Input
			label="Kata sandi (minimal 12 karakter)"
			name="password"
			type="password"
			required
			minlength={12}
			autocomplete="new-password"
		/>
		<Button type="submit" disabled={pending} class="w-full">
			{pending ? 'Membuat akun…' : 'Buat akun'}
		</Button>
	{/snippet}
</ActionForm>
