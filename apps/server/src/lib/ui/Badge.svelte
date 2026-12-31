<script lang="ts">
import Icon from './Icon.svelte';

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
</script>

<span
	class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold {gaya[
		tone
	]}"
>
	<Icon name={tone} class="size-3.5" />
	{label}
</span>
