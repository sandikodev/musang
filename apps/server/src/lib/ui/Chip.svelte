<script lang="ts">
/** Chip saringan tautan: target 44px, aria-current saat aktif, hitungan tabular. */
let {
	href,
	label,
	count,
	active = false
}: { href: string; label: string; count?: number; active?: boolean } = $props();
</script>

<a
	{href}
	aria-current={active ? 'page' : undefined}
	class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap tabular-nums {active
		? 'bg-accent font-semibold text-on-accent'
		: 'bg-raised text-fg ring-1 ring-line hover:ring-line-strong'}"
>
	{label}
	{#if count !== undefined}
		<span
			class="rounded-full px-1.5 text-xs {active ? 'bg-on-accent/20' : 'bg-sunken text-fg-muted'}"
		>
			{count}
		</span>
	{/if}
</a>
