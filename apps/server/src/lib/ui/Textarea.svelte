<script lang="ts">
/** Textarea berlabel terlihat. */
const uid = $props.id();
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
	hint?: string | undefined;
} = $props();
</script>

<label class="block" for={uid}>
	<span class="mb-1 block text-sm font-medium">{label}</span>
	<textarea
		id={uid}
		{name}
		{rows}
		{required}
		aria-describedby={hint ? `${uid}-hint` : undefined}
		class="ui-input"
	></textarea>
	{#if hint}
		<span id="{uid}-hint" class="mt-1 block text-sm text-fg-muted">{hint}</span>
	{/if}
</label>
