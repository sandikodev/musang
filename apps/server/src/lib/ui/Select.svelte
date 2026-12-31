<script lang="ts">
import type { Snippet } from 'svelte';

/** Select berlabel terlihat; opsi lewat children, hint terhubung aria-describedby. */
const uid = $props.id();
let {
	label,
	name,
	required = false,
	disabled = false,
	hint,
	children
}: {
	label: string;
	name: string;
	required?: boolean;
	disabled?: boolean;
	hint?: string | undefined;
	children: Snippet;
} = $props();
</script>

<label class="block" for={uid}>
	<span class="mb-1 block text-sm font-medium">{label}</span>
	<select
		id={uid}
		{name}
		{required}
		{disabled}
		aria-describedby={hint ? `${uid}-hint` : undefined}
		class="ui-input"
	>
		{@render children()}
	</select>
	{#if hint}
		<span id="{uid}-hint" class="mt-1 block text-sm text-fg-muted">{hint}</span>
	{/if}
</label>
