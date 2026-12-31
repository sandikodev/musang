<script lang="ts">
import type { Snippet } from 'svelte';

/** Tombol dasar: satu interface kecil, varian semantik, target >= 44px. */
let {
	variant = 'primary',
	type = 'button',
	disabled = false,
	class: className = '',
	onclick,
	children
}: {
	variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
	type?: 'button' | 'submit';
	disabled?: boolean;
	class?: string;
	onclick?: (event: MouseEvent) => void;
	children: Snippet;
} = $props();
</script>

<button {type} {disabled} {onclick} class="ui-btn ui-btn-{variant} {className}">
	{@render children()}
</button>
