<script lang="ts">
import type { Snippet } from 'svelte';
import { enhance } from '$app/forms';
import Button from './Button.svelte';

/**
 * Konfirmasi dua langkah untuk aksi destruktif form action server.
 * Langkah pertama <details>/<summary> (tetap berfungsi tanpa JS),
 * langkah kedua tombol submit eksplisit di panel konfirmasi, plus Batal.
 * Field tersembunyi/select form dikirim lewat snippet children.
 */
let {
	action,
	label,
	confirmLabel,
	description,
	class: className = '',
	summaryClass = 'text-danger',
	children
}: {
	action: string;
	label: string;
	confirmLabel: string;
	description: string;
	class?: string;
	summaryClass?: string;
	children?: Snippet;
} = $props();

let open = $state(false);
let pending = $state(false);
let summaryEl = $state<HTMLElement | null>(null);

function batal() {
	open = false;
	summaryEl?.focus();
}
</script>

<details bind:open class={className}>
	<summary
		bind:this={summaryEl}
		class="flex min-h-11 cursor-pointer list-none items-center justify-end rounded-full px-3 text-sm font-medium underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden {summaryClass}"
	>
		{label}
	</summary>
	<form
		method="POST"
		{action}
		class="mt-1 space-y-3 rounded-xl bg-danger/10 p-3 text-left"
		{@attach enhance(() => {
			pending = true;
			return async ({ update }) => {
				try {
					await update();
					open = false;
				} finally {
					pending = false;
				}
			};
		})}
	>
		<p class="text-sm text-danger">{description}</p>
		{@render children?.()}
		<div class="flex flex-wrap gap-2">
			<Button type="submit" variant="danger" disabled={pending}>
				{pending ? 'Memproses…' : confirmLabel}
			</Button>
			<Button variant="secondary" disabled={pending} onclick={batal}>Batal</Button>
		</div>
	</form>
</details>
