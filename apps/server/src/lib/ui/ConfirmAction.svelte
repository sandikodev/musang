<script lang="ts">
import type { Snippet } from 'svelte';
import { enhance } from '$app/forms';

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
	summaryClass = 'text-red-700 dark:text-red-300',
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
		class="mt-1 space-y-3 rounded-xl bg-red-50 p-3 text-left dark:bg-red-950/60"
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
		<p class="text-sm text-red-900 dark:text-red-100">{description}</p>
		{@render children?.()}
		<div class="flex flex-wrap gap-2">
			<button
				type="submit"
				disabled={pending}
				class="min-h-11 rounded-xl bg-red-700 px-4 font-semibold text-white disabled:opacity-50"
			>
				{pending ? 'Memproses…' : confirmLabel}
			</button>
			<button
				type="button"
				disabled={pending}
				onclick={batal}
				class="min-h-11 rounded-xl px-4 font-semibold ring-1 ring-stone-300 disabled:opacity-50 dark:ring-stone-600"
			>
				Batal
			</button>
		</div>
	</form>
</details>
