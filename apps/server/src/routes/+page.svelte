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

// Alert dibedakan per jenis: warna token status + ikon + role.
// Kritis menyela (role=alert), menipis/basi cukup diumumkan (role=status).
const alertStyle = (kind: string) =>
	({
		'kuota-kritis': {
			class: 'bg-kritis/10 text-kritis dark:bg-kritis-gelap/10 dark:text-kritis-gelap',
			role: 'alert' as const,
			path: 'M12 8v5m0 3h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'
		},
		'kuota-menipis': {
			class: 'bg-menipis/10 text-menipis dark:bg-menipis-gelap/10 dark:text-menipis-gelap',
			role: 'status' as const,
			path: 'M12 3 2 20h20L12 3Zm0 7v4m0 3h.01'
		},
		'data-basi': {
			class: 'bg-basi/10 text-basi dark:bg-basi-gelap/10 dark:text-basi-gelap',
			role: 'status' as const,
			path: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'
		}
	})[kind] ?? {
		class: 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-200',
		role: 'status' as const,
		path: 'M12 8v5m0 3h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'
	};
</script>

<h1 class="text-2xl font-bold">Akun Muse</h1>
<p class="mb-4 mt-1 text-sm text-stone-500 tabular-nums dark:text-stone-400">
	{data.total} akun saling pantau · paling siap dipakai di atas
</p>

{#if data.alerts.length > 0}
	<section aria-label="Peringatan" class="mb-4 space-y-2">
		{#each data.alerts as alert (alert.id)}
			{const style = $derived(alertStyle(alert.kind))}
			<p
				role={style.role}
				class="flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium tabular-nums {style.class}"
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
					<path d={style.path} />
				</svg>
				<span>{alert.message}</span>
			</p>
		{/each}
	</section>
{/if}

<nav aria-label="Saringan akun" class="mb-4 flex gap-1.5 overflow-x-auto pb-1">
	{#each filters as filter (filter.key)}
		<a
			href="/?saring={filter.key}"
			aria-current={data.filter === filter.key ? 'page' : undefined}
			class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium whitespace-nowrap tabular-nums {data.filter ===
			filter.key
				? 'bg-teal-700 text-white'
				: 'bg-white text-stone-700 ring-1 ring-stone-300 dark:bg-stone-900 dark:text-stone-200 dark:ring-stone-700'}"
		>
			{filter.label}
			<span
				class="rounded-full px-1.5 text-xs {data.filter === filter.key
					? 'bg-white/20'
					: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'}"
			>
				{data.counts[filter.key]}
			</span>
		</a>
	{/each}
</nav>

{#if data.profiles.length === 0}
	<p
		class="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-stone-500 dark:border-stone-700 dark:text-stone-400"
	>
		Tidak ada akun pada saringan ini.
	</p>
{:else}
	<section class="space-y-3" aria-label="Daftar akun">
		{#each data.profiles as profile, index (profile.profileId)}
			<ProfileCard {profile} now={data.now} palingSiap={data.filter === 'semua' && index === 0} />
		{/each}
	</section>
{/if}
