<script lang="ts">
import { type ProfileSnapshot, QUOTA_LABEL, quotaState } from '#lib/domain/quota';

let { profile, now }: { profile: ProfileSnapshot; now: number } = $props();
const state = $derived(quotaState(profile, now));
const badgeClass = $derived(
	{
		aman: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
		menipis: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
		kritis: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
		basi: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
		'belum-ada-data': 'bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-400'
	}[state]
);
const barClass = $derived(
	{
		aman: 'bg-green-600',
		menipis: 'bg-amber-500',
		kritis: 'bg-red-600',
		basi: 'bg-violet-500',
		'belum-ada-data': 'bg-stone-300'
	}[state]
);
const resetText = $derived(
	profile.resetAt
		? `${new Intl.DateTimeFormat('id-ID', {
				day: 'numeric',
				month: 'short',
				hour: '2-digit',
				minute: '2-digit',
				timeZone: 'Asia/Jakarta'
			}).format(profile.resetAt)} WIB`
		: null
);
</script>

<article
	class="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-stone-900"
>
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0">
			<h2 class="truncate font-semibold">{profile.label}</h2>
			<p class="truncate text-sm text-stone-500 dark:text-stone-400">{profile.email}</p>
		</div>
		<span class="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium {badgeClass}">
			{QUOTA_LABEL[state]}
		</span>
	</div>

	{#if profile.usedPercent !== null}
		<div class="mt-3 flex items-baseline gap-2">
			<span class="text-2xl font-bold">{profile.usedPercent}%</span>
			<span class="text-sm text-stone-500">terpakai{profile.plan ? ` · ${profile.plan}` : ''}</span>
		</div>
		<div
			class="mt-2 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
			role="progressbar"
			aria-valuenow={profile.usedPercent}
			aria-valuemin="0"
			aria-valuemax="100"
			aria-label="Kuota terpakai {profile.label}"
		>
			<div
				class="h-full rounded-full {barClass}"
				style="width: {Math.min(100, profile.usedPercent)}%"
			></div>
		</div>
		{#if resetText}
			<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">Reset {resetText}</p>
		{/if}
	{:else}
		<p class="mt-3 text-sm text-stone-500 dark:text-stone-400">Belum ada data kuota</p>
	{/if}

	{#if profile.currentTask}
		<p class="mt-2 truncate text-sm text-stone-600 dark:text-stone-300">
			Tugas: {profile.currentTask}
		</p>
	{/if}
</article>
