<script lang="ts">
import type { QuotaHistoryPoint } from '@musang/core/history';
import { formatPercent, formatTimestamp } from './format';

let { points, days, label }: { points: QuotaHistoryPoint[]; days: number; label: string } =
	$props();

const W = 260;
const H = 64;
const PAD = 4;

const coords = $derived.by(() => {
	if (points.length < 2) return '';
	const first = points[0]?.recordedAt ?? 0;
	const last = points[points.length - 1]?.recordedAt ?? first;
	const span = Math.max(1, last - first);
	return points
		.map((point) => {
			const x = PAD + ((point.recordedAt - first) / span) * (W - PAD * 2);
			const y = PAD + (Math.min(100, Math.max(0, point.usedPercent)) / 100) * (H - PAD * 2);
			return `${x.toFixed(1)},${y.toFixed(1)}`;
		})
		.join(' ');
});
const latest = $derived(points[points.length - 1] ?? null);
const earliest = $derived(points[0] ?? null);
</script>

{#if points.length >= 2 && latest && earliest}
	<figure class="mt-3">
		<svg
			viewBox="0 0 {W} {H}"
			class="h-16 w-full text-accent"
			role="img"
			aria-label="Grafik kuota terpakai {label} {days} hari terakhir: dari {formatPercent(
				earliest.usedPercent
			)} persen menjadi {formatPercent(latest.usedPercent)} persen, {points.length} titik data"
			preserveAspectRatio="none"
		>
			<line
				x1={PAD}
				y1={H - PAD}
				x2={W - PAD}
				y2={H - PAD}
				stroke="currentColor"
				stroke-opacity="0.25"
			/>
			<polyline
				points={coords}
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linejoin="round"
			/>
		</svg>
		<figcaption class="mt-1 flex justify-between text-xs text-fg-muted tabular-nums">
			<span>{days} hari · {points.length} titik</span>
			<span>
				{formatPercent(earliest.usedPercent)}% → {formatPercent(latest.usedPercent)}% terpakai
			</span>
			<span class="sr-only">
				Titik terakhir {formatTimestamp(latest.recordedAt)}, terpakai
				{formatPercent(latest.usedPercent)} persen.
			</span>
		</figcaption>
	</figure>
{:else}
	<p class="mt-3 text-xs text-fg-muted">
		Riwayat {days} hari belum cukup untuk grafik ({points.length} titik). Garis muncul setelah
		minimal dua check-in tercatat.
	</p>
{/if}
