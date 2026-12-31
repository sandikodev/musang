<script lang="ts">
import ProfileCard from '#lib/ui/ProfileCard.svelte';
import type { PageData } from './$types';

let { data }: { data: PageData } = $props();
const filters = [
	{ key: 'semua', label: 'Semua' },
	{ key: 'ada-data', label: 'Ada data' },
	{ key: 'belum-ada-data', label: 'Belum ada data' },
	{ key: 'terhubung', label: 'Terhubung' }
] as const;
</script>

{#if data.alerts.length > 0}
	<section aria-label="Peringatan" class="mb-4 space-y-2">
		{#each data.alerts as alert (alert.id)}
			<p
				class="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200"
			>
				{alert.message}
			</p>
		{/each}
	</section>
{/if}

<p class="mb-3 text-sm text-stone-500 dark:text-stone-400">
	{data.total} akun saling pantau · paling siap dipakai di atas
</p>

<nav aria-label="Saringan akun" class="mb-4 flex flex-wrap gap-2">
	{#each filters as filter (filter.key)}
		<a
			href="/?saring={filter.key}"
			aria-current={data.filter === filter.key ? 'page' : undefined}
			class="flex min-h-11 items-center rounded-full px-4 text-sm font-medium {data.filter ===
			filter.key
				? 'bg-teal-700 text-white'
				: 'bg-white text-stone-700 ring-1 ring-stone-300 dark:bg-stone-900 dark:text-stone-200 dark:ring-stone-700'}"
		>
			{filter.label}
		</a>
	{/each}
</nav>

{#if data.profiles.length === 0}
	<p
		class="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-stone-500 dark:border-stone-700"
	>
		Tidak ada akun pada saringan ini.
	</p>
{:else}
	<section class="space-y-3" aria-label="Daftar akun">
		{#each data.profiles as profile (profile.profileId)}
			<ProfileCard {profile} now={data.now} />
		{/each}
	</section>
{/if}
