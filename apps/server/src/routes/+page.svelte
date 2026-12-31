<script lang="ts">
import Alert from '#lib/ui/Alert.svelte';
import Chip from '#lib/ui/Chip.svelte';
import LinkButton from '#lib/ui/LinkButton.svelte';
import ProfileCard from '#lib/ui/ProfileCard.svelte';
import type { PageData } from './$types';

let { data }: { data: PageData } = $props();
const filters = [
	{ key: 'semua', label: 'Semua' },
	{ key: 'ada-data', label: 'Ada data' },
	{ key: 'belum-ada-data', label: 'Belum ada data' },
	{ key: 'terhubung', label: 'Terhubung' }
] as const;

// Jenis alert server -> tone Alert semantik.
const alertTone = (kind: string) =>
	({ 'kuota-kritis': 'danger', 'kuota-menipis': 'warning', 'data-basi': 'stale' })[kind] as
		| 'danger'
		| 'warning'
		| 'stale'
		| undefined;
</script>

<h1 class="text-2xl font-bold">Akun Muse</h1>
<p class="mb-4 mt-1 text-sm text-fg-muted tabular-nums">
	{data.total} akun saling pantau · paling siap dipakai di atas
</p>

{#if data.alerts.length > 0}
	<section aria-label="Peringatan" class="mb-4 space-y-2">
		{#each data.alerts as alert (alert.id)}
			<Alert tone={alertTone(alert.kind) ?? 'info'} class="tabular-nums">{alert.message}</Alert>
		{/each}
	</section>
{/if}

<nav aria-label="Saringan akun" class="mb-4 flex gap-1.5 overflow-x-auto pb-1">
	{#each filters as filter (filter.key)}
		<Chip
			href="/?saring={filter.key}"
			label={filter.label}
			count={data.counts[filter.key]}
			active={data.filter === filter.key}
		/>
	{/each}
</nav>

{#if data.profiles.length === 0}
	<div class="rounded-2xl border border-dashed border-line p-6 text-center text-fg-muted">
		<p>Tidak ada akun pada saringan ini.</p>
		<LinkButton href="/?saring=semua" variant="secondary" class="mt-3">Lihat semua akun</LinkButton>
	</div>
{:else}
	<section class="space-y-3" aria-label="Daftar akun">
		{#each data.profiles as profile, index (profile.profileId)}
			<ProfileCard {profile} now={data.now} palingSiap={data.filter === 'semua' && index === 0} />
		{/each}
	</section>
{/if}
