<script lang="ts">
import { formatPercent } from './format';
import { MOON_PHASE_LABEL, moonPhase, ringGeometry } from './moon';

/**
 * Cincin sisa kuota SVG murni dengan fase bulan. Hanya dirender pemakai
 * bila ada data; aria-label menyebut sisa dan fase secara eksplisit.
 */
let {
	sisa,
	label,
	toneClass = 'text-accent-ink'
}: { sisa: number; label: string; toneClass?: string } = $props();

const RADIUS = 52;
const geo = $derived(ringGeometry(sisa, RADIUS));
const phase = $derived(moonPhase(sisa));
</script>

{#if geo && phase}
	<figure class="flex flex-col items-center gap-1">
		<div class="relative size-32 sm:size-36">
			<svg
				viewBox="0 0 120 120"
				class="size-full -rotate-90 {toneClass}"
				role="img"
				aria-label="Sisa kuota {label}: {formatPercent(sisa)} persen, {MOON_PHASE_LABEL[phase]}"
			>
				<circle
					cx="60"
					cy="60"
					r={RADIUS}
					fill="none"
					stroke="var(--surface-sunken)"
					stroke-width="11"
				/>
				<circle
					cx="60"
					cy="60"
					r={RADIUS}
					fill="none"
					stroke="currentColor"
					stroke-width="11"
					stroke-linecap="round"
					stroke-dasharray={geo.circumference}
					stroke-dashoffset={geo.dashOffset}
				/>
			</svg>
			<div
				class="absolute inset-0 flex flex-col items-center justify-center tabular-nums"
				aria-hidden="true"
			>
				<span class="text-3xl font-extrabold tracking-tight sm:text-4xl">
					{formatPercent(sisa)}%
				</span>
				<span class="text-xs font-semibold tracking-wide text-fg-muted uppercase">sisa</span>
			</div>
		</div>
		<figcaption class="text-xs font-medium text-fg-muted">{MOON_PHASE_LABEL[phase]}</figcaption>
	</figure>
{/if}
