<script lang="ts">
/**
 * Badge status: ikon + kata + warna token semantik (tidak pernah warna saja).
 * Tone mengikuti keadaan kuota; netral untuk status non-kuota.
 */
let {
	tone,
	label
}: {
	tone: 'aman' | 'menipis' | 'kritis' | 'basi' | 'netral' | 'aksen';
	label: string;
} = $props();

const gaya = {
	aman: 'bg-success/10 text-success',
	menipis: 'bg-warning/10 text-warning',
	kritis: 'bg-danger/10 text-danger',
	basi: 'bg-stale/10 text-stale',
	netral: 'bg-sunken text-fg-muted',
	aksen: 'bg-accent text-on-accent'
} as const;
const ikon = {
	aman: 'M20 6 9 17l-5-5',
	menipis: 'M12 3 2 20h20L12 3Zm0 7v4m0 3h.01',
	kritis: 'M12 8v5m0 3h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
	basi: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
	netral:
		'M9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.7m0 4h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
	aksen: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z'
} as const;
</script>

<span
	class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold {gaya[
		tone
	]}"
>
	<svg
		aria-hidden="true"
		viewBox="0 0 24 24"
		class="size-3.5"
		fill="none"
		stroke="currentColor"
		stroke-width="2.2"
		stroke-linecap="round"
		stroke-linejoin="round"
	>
		<path d={ikon[tone]} />
	</svg>
	{label}
</span>
