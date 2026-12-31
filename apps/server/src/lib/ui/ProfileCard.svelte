<script lang="ts">
import { type ProfileSnapshot, QUOTA_LABEL, quotaState } from '#lib/domain/quota';
import {
	dataAge,
	formatPercent,
	formatTimestamp,
	readinessReason,
	relativeReset,
	remainingPercent
} from './format';

let {
	profile,
	now,
	palingSiap = false
}: { profile: ProfileSnapshot; now: number; palingSiap?: boolean } = $props();

const state = $derived(quotaState(profile, now));
const sisa = $derived(profile.usedPercent === null ? null : remainingPercent(profile.usedPercent));
const alasan = $derived(palingSiap ? readinessReason(profile, now) : null);

// Warna status dari token brand (--status-* via tema di app.css), bukan
// palet one-off: bg tint + teks token, varian -gelap untuk latar gelap.
const badgeClass = $derived(
	{
		aman: 'bg-aman/10 text-aman dark:bg-aman-gelap/10 dark:text-aman-gelap',
		menipis: 'bg-menipis/10 text-menipis dark:bg-menipis-gelap/10 dark:text-menipis-gelap',
		kritis: 'bg-kritis/10 text-kritis dark:bg-kritis-gelap/10 dark:text-kritis-gelap',
		basi: 'bg-basi/10 text-basi dark:bg-basi-gelap/10 dark:text-basi-gelap',
		'belum-ada-data': 'bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-300'
	}[state]
);
const barClass = $derived(
	{
		aman: 'bg-aman dark:bg-aman-gelap',
		menipis: 'bg-menipis dark:bg-menipis-gelap',
		kritis: 'bg-kritis dark:bg-kritis-gelap',
		basi: 'bg-basi dark:bg-basi-gelap',
		'belum-ada-data': 'bg-stone-300 dark:bg-stone-600'
	}[state]
);
// Ikon badge per status (selain warna + kata): centang, segitiga seru,
// lingkaran seru, jam, tanda tanya. SVG inline currentColor, bukan emoji.
const ikonPath = $derived(
	{
		aman: 'M20 6 9 17l-5-5',
		menipis: 'M12 3 2 20h20L12 3Zm0 7v4m0 3h.01',
		kritis: 'M12 8v5m0 3h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
		basi: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
		'belum-ada-data':
			'M9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.7m0 4h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'
	}[state]
);
</script>

<article
	class="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-stone-900 {alasan
		? 'ring-2 ring-teal-700 dark:ring-teal-300'
		: ''}"
>
	{#if alasan}
		<p class="mb-2 flex flex-wrap items-center gap-2 text-sm">
			<span
				class="rounded-full bg-teal-700 px-2.5 py-1 text-xs font-bold text-white dark:bg-teal-300 dark:text-teal-950"
			>
				Paling siap
			</span>
			<span class="text-stone-600 tabular-nums dark:text-stone-300">{alasan}</span>
		</p>
	{/if}
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0">
			<h2 class="truncate font-semibold" title={profile.label}>{profile.label}</h2>
			<p class="truncate text-sm text-stone-500 dark:text-stone-400" title={profile.email}>
				{profile.email}
			</p>
		</div>
		<span
			class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium {badgeClass}"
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
				<path d={ikonPath} />
			</svg>
			{QUOTA_LABEL[state]}
		</span>
	</div>

	{#if profile.usedPercent !== null && sisa !== null}
		<div class="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
			<span class="text-sm font-medium text-stone-500 dark:text-stone-400">Sisa</span>
			<span class="text-3xl font-bold">{formatPercent(sisa)}%</span>
			<span class="text-sm text-stone-500 dark:text-stone-400">
				terpakai {formatPercent(profile.usedPercent)}%{profile.plan ? ` · ${profile.plan}` : ''}
			</span>
		</div>
		<div
			class="mt-2 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
			role="progressbar"
			aria-valuenow={Math.round(sisa)}
			aria-valuemin="0"
			aria-valuemax="100"
			aria-label="Sisa kuota {profile.label}: {formatPercent(sisa)} persen"
		>
			<div class="h-full rounded-full {barClass}" style="width: {sisa}%"></div>
		</div>
		<div class="mt-2 space-y-0.5 text-sm text-stone-500 tabular-nums dark:text-stone-400">
			{#if profile.resetAt !== null}
				<p>
					Reset {relativeReset(profile.resetAt, now)}
					<span class="text-stone-400 dark:text-stone-500">
						({formatTimestamp(profile.resetAt)})
					</span>
				</p>
			{/if}
			{#if profile.lastSeenAt !== null}
				<p>Diperbarui {dataAge(profile.lastSeenAt, now)}</p>
			{/if}
		</div>
	{:else}
		<p class="mt-3 text-sm text-stone-500 dark:text-stone-400">Belum ada data kuota</p>
		{#if profile.lastSeenAt !== null}
			<p class="mt-1 text-sm text-stone-500 tabular-nums dark:text-stone-400">
				Terakhir terlihat {dataAge(profile.lastSeenAt, now)}
			</p>
		{/if}
	{/if}

	{#if profile.currentTask}
		<p class="mt-2 truncate text-sm text-stone-600 dark:text-stone-300" title={profile.currentTask}>
			Tugas: {profile.currentTask}
		</p>
	{/if}
</article>
