<script lang="ts">
import {
	type ProfileSnapshot,
	QUOTA_LABEL,
	quotaState,
	totalRemainingPercent
} from '@musang/core/quota';
import type { ProfileHistory } from '#lib/server/application/history';
import Badge from './Badge.svelte';
import Card from './Card.svelte';
import {
	dataAge,
	formatPercent,
	formatTimestamp,
	relativeReset,
	remainingPercent,
	staleBadgeLabel,
	staleNotice
} from './format';
import HistoryChart from './HistoryChart.svelte';

let {
	profile,
	now,
	persona = null,
	history = null,
	historyDays = 7
}: {
	profile: ProfileSnapshot;
	now: number;
	persona?: { name: string; role: string; presence: string } | null;
	history?: ProfileHistory | null;
	historyDays?: number;
} = $props();

const state = $derived(quotaState(profile, now));
const sisa = $derived(profile.usedPercent === null ? null : remainingPercent(profile.usedPercent));
const sisaAdditional = $derived(
	profile.additionalUsedPercent == null ? null : remainingPercent(profile.additionalUsedPercent)
);
const sisaTotal = $derived(totalRemainingPercent(profile));

const basiLabel = $derived(staleBadgeLabel(profile, now));
const basiNotice = $derived(staleNotice(profile, now));

const barClass = $derived(
	{
		aman: 'bg-success',
		menipis: 'bg-warning',
		kritis: 'bg-danger',
		basi: 'bg-stale',
		'belum-ada-data': 'bg-sunken'
	}[state]
);
</script>

<Card as="article" class="h-full">
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0">
			<h2 class="truncate font-semibold" title={profile.label}>{profile.label}</h2>
			<p class="truncate text-sm text-fg-muted" title={profile.email}>
				{profile.email}
			</p>
			<p class="mt-0.5 text-xs text-fg-muted">
				Status {profile.status}{profile.claimed ? ' · terhubung' : ''}
			</p>
			{#if persona}
				<p class="mt-0.5 text-xs text-fg-muted">
					Persona {persona.name}{persona.role ? ` · ${persona.role}` : ''} · {persona.presence}
				</p>
			{/if}
		</div>
		<Badge
			tone={state === 'belum-ada-data' ? 'netral' : state}
			label={basiLabel ?? QUOTA_LABEL[state]}
		/>
	</div>

	{#if basiNotice}
		<p
			role="status"
			class="mt-3 rounded-xl bg-stale/10 px-3 py-2 text-sm font-medium text-stale tabular-nums"
		>
			{basiNotice}
		</p>
	{/if}

	{#if profile.usedPercent !== null && sisa !== null}
		<div class="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
			<span class="text-sm font-medium text-fg-muted">Sisa</span>
			<span class="text-3xl font-bold">{formatPercent(sisa)}%</span>
			<span class="text-sm text-fg-muted">
				terpakai {formatPercent(profile.usedPercent)}%{profile.plan ? ` · ${profile.plan}` : ''}
			</span>
		</div>
		<div
			class="mt-2 h-2 overflow-hidden rounded-full bg-sunken"
			role="progressbar"
			aria-valuenow={Math.round(sisa)}
			aria-valuemin="0"
			aria-valuemax="100"
			aria-label="Sisa kuota {profile.label}: {formatPercent(sisa)} persen"
		>
			<div class="h-full rounded-full {barClass}" style="width: {sisa}%"></div>
		</div>
		{#if sisaAdditional !== null && profile.additionalUsedPercent != null}
			<div class="mt-3 tabular-nums">
				<p class="text-sm">
					<span class="font-medium text-fg-muted">Additional tokens sisa</span>
					<span class="font-bold">{formatPercent(sisaAdditional)}%</span>
					<span class="text-fg-muted">
						terpakai {formatPercent(profile.additionalUsedPercent)}%
					</span>
				</p>
				<div
					class="mt-1 h-2 overflow-hidden rounded-full bg-sunken"
					role="progressbar"
					aria-valuenow={Math.round(sisaAdditional)}
					aria-valuemin="0"
					aria-valuemax="100"
					aria-label="Sisa additional tokens {profile.label}: {formatPercent(
						sisaAdditional
					)} persen"
				>
					<div class="h-full rounded-full bg-accent" style="width: {sisaAdditional}%"></div>
				</div>
				{#if sisaTotal !== null}
					<p class="mt-1 text-sm text-fg-muted">
						Total sisa kedua meter
						<span class="font-semibold text-fg">{formatPercent(sisaTotal)}%</span>
					</p>
				{/if}
			</div>
		{/if}
		<div class="mt-2 space-y-0.5 text-sm text-fg-muted tabular-nums">
			{#if profile.resetAt !== null}
				<p>
					Reset {relativeReset(profile.resetAt, now)}
					<span class="text-fg-muted"> ({formatTimestamp(profile.resetAt)}) </span>
				</p>
			{/if}
			{#if profile.lastSeenAt !== null}
				<p>Diperbarui {dataAge(profile.lastSeenAt, now)}</p>
			{/if}
		</div>
	{:else}
		<p class="mt-3 text-sm text-fg-muted">Belum ada data kuota</p>
		{#if profile.lastSeenAt !== null}
			<p class="mt-1 text-sm text-fg-muted tabular-nums">
				Terakhir terlihat {dataAge(profile.lastSeenAt, now)}
			</p>
		{/if}
	{/if}

	{#if history}
		<HistoryChart points={history.points} days={historyDays} label={profile.label} />
		{#if history.pace.status === 'habis-sebelum-reset' && history.pace.exhaustAt !== null}
			<p class="mt-1 text-sm font-medium text-danger tabular-nums">
				Pace saat ini: kuota diperkirakan habis {relativeReset(history.pace.exhaustAt, now)},
				sebelum reset.
			</p>
		{:else if history.pace.status === 'aman' && history.pace.ratePerHour !== null}
			<p class="mt-1 text-xs text-fg-muted tabular-nums">
				Pace {formatPercent(history.pace.ratePerHour)}%/jam, aman sampai reset.
			</p>
		{/if}
	{/if}

	{#if profile.currentTask}
		<p class="mt-2 truncate text-sm text-fg-muted" title={profile.currentTask}>
			Tugas: {profile.currentTask}
		</p>
	{/if}
</Card>
