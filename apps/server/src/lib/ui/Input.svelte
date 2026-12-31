<script lang="ts">
/** Field teks berlabel terlihat; hint opsional di bawah label. */
let {
	label,
	name,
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
	type?: string;
	value?: string;
	required?: boolean;
	autocomplete?: 'email' | 'current-password' | 'new-password' | 'name' | 'one-time-code' | 'off';
	placeholder?: string;
	inputmode?: 'numeric' | 'email' | 'url' | 'text';
	minlength?: number;
	hint?: string;
} = $props();
</script>

<label class="block">
	<span class="mb-1 block text-sm font-medium">{label}</span>
	<input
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
		<span class="mt-1 block text-sm text-fg-muted">{hint}</span>
	{/if}
</label>
