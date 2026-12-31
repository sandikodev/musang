<script lang="ts">
import type { Snippet } from 'svelte';

/** Tautan berbentuk tombol (navigasi, bukan aksi form). */
let {
	href,
	variant = 'primary',
	class: className = '',
	children
}: {
	href: string;
	variant?: 'primary' | 'secondary' | 'ghost';
	class?: string;
	children: Snippet;
} = $props();
</script>

<a {href} class="ui-btn ui-btn-{variant} {className}">{@render children()}</a>
