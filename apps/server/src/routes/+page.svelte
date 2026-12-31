<script lang="ts">
import mascotUrl from '@musang/brand/assets/mascot.svg';
import { QUOTA_LABEL, quotaState } from '@musang/core/quota';
import Alert from '#lib/ui/Alert.svelte';
import Badge from '#lib/ui/Badge.svelte';
import Card from '#lib/ui/Card.svelte';
import Chip from '#lib/ui/Chip.svelte';
import {
	dataAge,
	formatPercent,
	formatTimestamp,
	readinessReason,
	relativeReset,
	remainingPercent
} from '#lib/ui/format';
import LinkButton from '#lib/ui/LinkButton.svelte';
import MoonRing from '#lib/ui/MoonRing.svelte';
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

// Hero hanya pada saringan "semua" dan hanya bila akun teratas benar-benar
// punya data untuk diklaim paling siap; tanpa data, tidak ada klaim.
const hero = $derived(data.filter === 'semua' ? (data.profiles[0] ?? null) : null);
const heroAlasan = $derived(hero ? readinessReason(hero, data.now) : null);
const heroSisa = $derived(
	hero && hero.usedPercent !== null ? remainingPercent(hero.usedPercent) : null
);
const heroState = $derived(hero ? quotaState(hero, data.now) : null);
const heroTone = $derived(
	heroState === 'kritis'
		? 'text-danger'
		: heroState === 'menipis'
			? 'text-warning'
			: heroState === 'basi'
				? 'text-stale'
				: 'text-success'
);
const gridProfiles = $derived(hero && heroAlasan ? data.profiles.slice(1) : data.profiles);
</script>

<div class="flex flex-wrap items-end justify-between gap-2">
	<div>
		<h1 class="text-2xl font-extrabold tracking-tight sm:text-3xl">Akun Muse</h1>
		<p class="mt-1 text-sm text-fg-muted tabular-nums">
			{data.total} akun saling pantau · paling siap dipakai di atas{#if data.staleCount > 0}
				· <span class="font-semibold text-stale">{data.staleCount} data basi</span>
			{/if}
		</p>
	</div>
</div>

{#if data.alerts.length > 0}
	<section aria-label="Peringatan" class="mt-4 space-y-2">
		{#each data.alerts as alert (alert.id)}
			<Alert tone={alertTone(alert.kind) ?? 'info'} class="tabular-nums">{alert.message}</Alert>
		{/each}
	</section>
{/if}

{#if hero && heroAlasan && heroSisa !== null && heroState}
	<Card as="section" class="mt-5 ring-2 ring-accent">
		<div class="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-7">
			<MoonRing sisa={heroSisa} label={hero.label} toneClass={heroTone} />
			<div class="min-w-0 flex-1 text-center sm:text-left">
				<p class="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
					<Badge tone="aksen" label="Paling siap" />
					<Badge
						tone={heroState === 'belum-ada-data' ? 'netral' : heroState}
						label={QUOTA_LABEL[heroState]}
					/>
				</p>
				<h2 class="mt-2 truncate text-xl font-bold" title={hero.label}>{hero.label}</h2>
				<p class="truncate text-sm text-fg-muted" title={hero.email}>{hero.email}</p>
				<p class="mt-2 text-sm font-medium tabular-nums">{heroAlasan}</p>
				<div class="mt-2 space-y-0.5 text-sm text-fg-muted tabular-nums">
					<p>
						Terpakai {formatPercent(hero.usedPercent ?? 0)}%{hero.plan
							? ` · paket ${hero.plan}`
							: ''}
					</p>
					{#if hero.resetAt !== null}
						<p>
							Reset {relativeReset(hero.resetAt, data.now)}
							<span>({formatTimestamp(hero.resetAt)})</span>
						</p>
					{/if}
					{#if hero.lastSeenAt !== null}
						<p>Diperbarui {dataAge(hero.lastSeenAt, data.now)}</p>
					{/if}
					{#if hero.currentTask}
						<p class="truncate" title={hero.currentTask}>Tugas: {hero.currentTask}</p>
					{/if}
				</div>
			</div>
		</div>
	</Card>
{:else if data.total > 0 && data.filter === 'semua'}
	<Card as="section" class="mt-5">
		<div class="flex items-center gap-4">
			<img src={mascotUrl} alt="" width="72" height="72" class="size-16 shrink-0 sm:size-[4.5rem]">
			<div>
				<h2 class="font-bold">Belum ada yang bisa disebut paling siap</h2>
				<p class="mt-1 text-sm text-fg-muted">
					Akun teratas belum punya data kuota segar, jadi musang tidak mengarang angka. Data masuk
					lewat check-in token pairing atau pantauan akun terkait.
				</p>
			</div>
		</div>
	</Card>
{/if}

{#if data.total > 0}
	<section aria-labelledby="judul-kalender-reset" class="mt-5">
		<h2 id="judul-kalender-reset" class="text-base font-bold">Kalender reset</h2>
		{#if data.resets.length === 0}
			<p class="mt-2 rounded-2xl border border-dashed border-line p-4 text-sm text-fg-muted">
				Belum ada reset mendatang yang diketahui. Waktu reset muncul setelah akun check-in dengan
				data reset; musang tidak mengarang jadwalnya.
			</p>
		{:else}
			<ol class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
				{#each data.resets.slice(0, 9) as reset (reset.profileId)}
					<li
						class="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-raised px-3.5 py-2 text-sm ring-1 ring-line tabular-nums"
					>
						<span class="font-semibold">{reset.label}</span>
						<span>reset {relativeReset(reset.resetAt, data.now)}</span>
						<span class="text-fg-muted">({formatTimestamp(reset.resetAt)})</span>
						{#if reset.stale}
							<Badge tone="basi" label="Data basi" />
						{/if}
					</li>
				{/each}
			</ol>
			{#if data.resets.length > 9}
				<p class="mt-2 text-sm text-fg-muted tabular-nums">
					+{data.resets.length - 9} reset mendatang lain setelahnya.
				</p>
			{/if}
		{/if}
	</section>
{/if}

<nav aria-label="Jendela riwayat" class="mt-5 flex gap-1.5">
	<Chip
		href="/?saring={data.filter}&riwayat=7"
		label="Riwayat 7 hari"
		active={data.historyDays === 7}
	/>
	<Chip
		href="/?saring={data.filter}&riwayat=30"
		label="Riwayat 30 hari"
		active={data.historyDays === 30}
	/>
</nav>

<nav aria-label="Saringan akun" class="mt-3 flex gap-1.5 overflow-x-auto pb-1">
	{#each filters as filter (filter.key)}
		<Chip
			href="/?saring={filter.key}&riwayat={data.historyDays}"
			label={filter.label}
			count={data.counts[filter.key]}
			active={data.filter === filter.key}
		/>
	{/each}
</nav>

{#if data.profiles.length === 0}
	<div class="mt-2 rounded-2xl border border-dashed border-line p-6 text-center">
		<img src={mascotUrl} alt="" width="96" height="96" class="mx-auto size-24">
		<h2 class="mt-2 font-bold">
			{data.total === 0 ? 'Belum ada akun yang dipantau' : 'Tidak ada akun pada saringan ini'}
		</h2>
		<p class="mx-auto mt-1 max-w-sm text-sm text-fg-muted">
			{data.total === 0
				? 'Musang masih menunggu. Admin bisa menambahkan akun dari halaman Admin, lalu akun melaporkan kuotanya lewat check-in.'
				: 'Coba saringan lain untuk melihat akun yang ada.'}
		</p>
		{#if data.total > 0}
			<LinkButton href="/?saring=semua" variant="secondary" class="mt-3">
				Lihat semua akun
			</LinkButton>
		{/if}
	</div>
{:else if gridProfiles.length > 0}
	<section aria-label="Daftar akun" class="mt-2">
		{#if hero && heroAlasan}
			<h2 class="mb-3 text-base font-bold">Akun lain</h2>
		{/if}
		<div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
			{#each gridProfiles as profile (profile.profileId)}
				<ProfileCard
					{profile}
					now={data.now}
					persona={data.personas[profile.profileId] ?? null}
					history={data.histories[profile.profileId] ?? null}
					historyDays={data.historyDays}
				/>
			{/each}
		</div>
	</section>
{/if}
