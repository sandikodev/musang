<script lang="ts">
import type { Snippet } from 'svelte';
import Icon from './Icon.svelte';

/**
 * Pesan umpan balik: ikon + warna token + role. Danger menyela
 * (role=alert), sisanya diumumkan sopan (role=status).
 */
let {
	tone = 'info',
	class: className = '',
	children
}: {
	tone?: 'danger' | 'success' | 'warning' | 'stale' | 'info';
	class?: string;
	children: Snippet;
} = $props();

const gaya = {
	danger: 'bg-danger/10 text-danger',
	success: 'bg-success/10 text-success',
	warning: 'bg-warning/10 text-warning',
	stale: 'bg-stale/10 text-stale',
	info: 'bg-sunken text-fg'
} as const;
const ikon = {
	danger: 'kritis',
	success: 'aman',
	warning: 'menipis',
	stale: 'basi',
	info: 'info'
} as const;
</script>

<div
	role={tone === 'danger' ? 'alert' : 'status'}
	class="flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium {gaya[tone]} {className}"
>
	<Icon name={ikon[tone]} class="mt-0.5 size-4 shrink-0" />
	<div class="min-w-0 flex-1">{@render children()}</div>
</div>
