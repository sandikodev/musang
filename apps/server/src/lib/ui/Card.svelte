<script lang="ts">
import type { Snippet } from 'svelte';

/** Kartu permukaan terangkat; elemen semantik dipilih pemakai. */
let {
	as = 'div',
	class: className = '',
	children
}: {
	as?: 'div' | 'section' | 'article';
	class?: string;
	children: Snippet;
} = $props();
</script>

<svelte:element this={as} class="ui-card p-4 sm:p-5 {className}">
	{@render children()}
</svelte:element>
