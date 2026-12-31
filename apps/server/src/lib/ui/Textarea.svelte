<script lang="ts">
/** Textarea berlabel terlihat. */
let {
	label,
	name,
	rows = 4,
	required = false,
	hint
}: {
	label: string;
	name: string;
	rows?: number;
	required?: boolean;
	hint?: string;
} = $props();
</script>

<label class="block">
	<span class="mb-1 block text-sm font-medium">{label}</span>
	<textarea {name} {rows} {required} class="ui-input"></textarea>
	{#if hint}
		<span class="mt-1 block text-sm text-fg-muted">{hint}</span>
	{/if}
</label>
