<script lang="ts">
/** Field teks berlabel terlihat; hint opsional di bawah label. */
const uid = $props.id();
let {
	label,
	name,
	id,
	type = 'text',
	value = $bindable(''),
	required = false,
	autocomplete,
	placeholder,
	inputmode,
	minlength,
	hint
}: {
	label: string;
	name?: string;
	id?: string | undefined;
	type?: string;
	value?: string;
	required?: boolean;
	autocomplete?: 'email' | 'current-password' | 'new-password' | 'name' | 'one-time-code' | 'off';
	placeholder?: string;
	inputmode?: 'numeric' | 'email' | 'url' | 'text';
	minlength?: number;
	hint?: string | undefined;
} = $props();
</script>

<label class="block" for={id ?? uid}>
	<span class="mb-1 block text-sm font-medium">{label}</span>
	<input
		id={id ?? uid}
		aria-describedby={hint ? `${id ?? uid}-hint` : undefined}
		{name}
		{type}
		bind:value
		{required}
		{autocomplete}
		{placeholder}
		{inputmode}
		{minlength}
		class="ui-input"
	>
	{#if hint}
		<span id="{id ?? uid}-hint" class="mt-1 block text-sm text-fg-muted">{hint}</span>
	{/if}
</label>
