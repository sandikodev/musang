<script lang="ts">
import type { Snippet } from 'svelte';
import { enhance } from '$app/forms';

/**
 * Form action server dengan pending state (enhance progresif: tanpa JS
 * form tetap terkirim biasa). Snippet menerima `pending` untuk menonaktifkan
 * tombol submit dan mengganti labelnya selama permintaan berjalan.
 */
let {
	action,
	class: className = '',
	children
}: { action?: string; class?: string; children: Snippet<[boolean]> } = $props();

let pending = $state(false);
</script>

<form
	method="POST"
	aria-busy={pending}
	{action}
	class={className}
	{@attach enhance(() => {
		pending = true;
		return async ({ update }) => {
			try {
				await update();
			} finally {
				pending = false;
			}
		};
	})}
>
	{@render children(pending)}
</form>
