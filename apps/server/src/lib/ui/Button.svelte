<script lang="ts">
import type { Snippet } from 'svelte';

/** Tombol dasar: satu interface kecil, varian semantik, target >= 44px. */
let {
	variant = 'primary',
	type = 'button',
	disabled = false,
	busy = false,
	ariaLabel,
	class: className = '',
	onclick,
	children
}: {
	variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
	type?: 'button' | 'submit';
	disabled?: boolean;
	/** Aksi sedang berjalan: diumumkan aria-busy dan tombol nonaktif. */
	busy?: boolean;
	ariaLabel?: string;
	class?: string;
	onclick?: (event: MouseEvent) => void;
	children: Snippet;
} = $props();
</script>

<button
	{type}
	disabled={disabled || busy}
	aria-busy={busy || undefined}
	aria-label={ariaLabel}
	{onclick}
	class="ui-btn ui-btn-{variant} {className}"
>
	{@render children()}
</button>
