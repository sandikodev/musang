<script lang="ts">
import type { Snippet } from 'svelte';

/** Select berlabel terlihat; opsi lewat children. */
let {
	label,
	name,
	required = false,
	children
}: { label: string; name: string; required?: boolean; children: Snippet } = $props();
</script>

<label class="block">
	<span class="mb-1 block text-sm font-medium">{label}</span>
	<select {name} {required} class="ui-input">
		{@render children()}
	</select>
</label>
