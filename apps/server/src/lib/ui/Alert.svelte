<script lang="ts">
import type { Snippet } from 'svelte';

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
	danger: 'M12 8v5m0 3h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
	success: 'M20 6 9 17l-5-5',
	warning: 'M12 3 2 20h20L12 3Zm0 7v4m0 3h.01',
	stale: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
	info: 'M12 11v5m0-8h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'
} as const;
</script>

<div
	role={tone === 'danger' ? 'alert' : 'status'}
	class="flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium {gaya[tone]} {className}"
>
	<svg
		aria-hidden="true"
		viewBox="0 0 24 24"
		class="mt-0.5 size-4 shrink-0"
		fill="none"
		stroke="currentColor"
		stroke-width="2.2"
		stroke-linecap="round"
		stroke-linejoin="round"
	>
		<path d={ikon[tone]} />
	</svg>
	<div class="min-w-0 flex-1">{@render children()}</div>
</div>
