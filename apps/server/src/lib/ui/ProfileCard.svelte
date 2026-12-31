<script lang="ts">
import { type ProfileSnapshot, QUOTA_LABEL, quotaState } from '@musang/core/quota';
import Badge from './Badge.svelte';
import Card from './Card.svelte';
import { dataAge, formatPercent, formatTimestamp, relativeReset, remainingPercent } from './format';

let {
	profile,
	now,
	persona = null
}: {
	profile: ProfileSnapshot;
	now: number;
	persona?: { name: string; role: string; presence: string } | null;
} = $props();

const state = $derived(quotaState(profile, now));
const sisa = $derived(profile.usedPercent === null ? null : remainingPercent(profile.usedPercent));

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
		<Badge tone={state === 'belum-ada-data' ? 'netral' : state} label={QUOTA_LABEL[state]} />
	</div>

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

	{#if profile.currentTask}
		<p class="mt-2 truncate text-sm text-fg-muted" title={profile.currentTask}>
			Tugas: {profile.currentTask}
		</p>
	{/if}
</Card>
