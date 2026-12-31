<script lang="ts">
import type { ActionData, PageData } from './$types';

let { data, form }: { data: PageData; form: ActionData } = $props();

const fmt = (ms: number | null) =>
	ms === null
		? '-'
		: new Intl.DateTimeFormat('id-ID', {
				dateStyle: 'medium',
				timeStyle: 'short',
				timeZone: 'Asia/Jakarta'
			}).format(ms);
const userEmail = (id: string) => data.users.find((user) => user.id === id)?.email ?? id;
const profileEmail = (id: string) =>
	data.profiles.find((profile) => profile.id === id)?.email ?? id;
const inputClass =
	'min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900';
const buttonClass = 'min-h-11 rounded-xl bg-teal-700 px-4 font-semibold text-white';
const smallButton =
	'min-h-11 rounded-full px-3 text-sm text-red-700 underline-offset-4 hover:underline dark:text-red-300';
const sectionClass =
	'rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800';
</script>

<h1 class="mb-1 text-2xl font-bold">Admin</h1>
<p class="mb-5 text-sm text-stone-500 dark:text-stone-400">
	Undangan, token check-in, akses profil, dan status pengiriman alert.
</p>

{#if form?.error}
	<p
		class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
	>
		{form.error}
	</p>
{/if}
{#if form?.notice}
	<div
		class="mb-4 rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100"
	>
		<p>{form.notice}</p>
		{#if form.secretOnce}
			<p
				class="mt-2 break-all whitespace-pre-line rounded-lg bg-white/70 p-2 font-mono text-xs dark:bg-black/30"
			>
				{form.secretOnce}
			</p>
		{/if}
	</div>
{/if}

<div class="space-y-4">
	<details class={sectionClass} open>
		<summary class="min-h-11 cursor-pointer font-semibold">Tambah akun</summary>
		<form method="POST" action="?/akun-tambah" class="mt-3 space-y-3">
			<label class="block">
				<span class="mb-1 block text-sm">Tempel daftar email, satu per baris</span>
				<textarea name="emails" rows="4" required class={inputClass}></textarea>
			</label>
			<button type="submit" class={buttonClass}>Tambahkan</button>
		</form>
	</details>

	<details class={sectionClass} open>
		<summary class="min-h-11 cursor-pointer font-semibold">Undangan pengguna</summary>
		<form method="POST" action="?/undangan-buat" class="mt-3 space-y-3">
			<input name="email" type="email" required placeholder="email@contoh.id" class={inputClass}>
			<select name="role" class={inputClass} aria-label="Peran">
				<option value="member">Member</option>
				<option value="viewer">Viewer</option>
				<option value="admin">Admin</option>
			</select>
			<button type="submit" class={buttonClass}>Buat undangan 24 jam</button>
		</form>
		<form method="POST" action="?/undangan-massal" class="mt-4 space-y-3">
			<label class="block">
				<span class="mb-1 block text-sm">
					Atau undangan massal: tempel daftar email, satu per baris. Email yang sudah jadi pengguna
					atau masih punya undangan aktif dilewati; tautan hasil hanya tampil sekali.
				</span>
				<textarea name="emails" rows="4" required class={inputClass}></textarea>
			</label>
			<select name="role" class={inputClass} aria-label="Peran undangan massal">
				<option value="member">Member</option>
				<option value="viewer">Viewer</option>
				<option value="admin">Admin</option>
			</select>
			<button type="submit" class={buttonClass}>Buat undangan massal</button>
		</form>
		<ul class="mt-4 space-y-2 text-sm">
			{#each data.invites as invite (invite.id)}
				<li
					class="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 dark:border-stone-800"
				>
					<span
						>{invite.email} · {invite.role} · <strong>{invite.status}</strong><br>
						<span class="text-stone-500">kedaluwarsa {fmt(invite.expiresAt)}</span></span
					>
					{#if invite.status === 'aktif'}
						<form method="POST" action="?/undangan-cabut">
							<input type="hidden" name="id" value={invite.id}>
							<button type="submit" class={smallButton}>Cabut</button>
						</form>
					{/if}
				</li>
			{:else}
				<li class="text-stone-500">Belum ada undangan.</li>
			{/each}
		</ul>
	</details>

	<details class={sectionClass}>
		<summary class="min-h-11 cursor-pointer font-semibold">Token check-in per akun</summary>
		<form method="POST" action="?/token-buat" class="mt-3 space-y-3">
			<select name="profileId" required class={inputClass} aria-label="Profil">
				{#each data.profiles as profile (profile.id)}
					<option value={profile.id}>{profile.email}</option>
				{/each}
			</select>
			<div class="flex flex-wrap gap-2">
				<button type="submit" class={buttonClass}>Buat token</button>
				<button
					type="submit"
					formaction="?/token-rotasi"
					class="min-h-11 rounded-xl px-4 font-semibold ring-1 ring-stone-300 dark:ring-stone-700"
				>
					Rotasi (cabut lama)
				</button>
			</div>
		</form>
		<ul class="mt-4 space-y-2 text-sm">
			{#each data.tokens as token (token.id)}
				<li
					class="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 dark:border-stone-800"
				>
					<span
						>{token.profileEmail} · {token.active ? 'aktif' : 'tidak aktif'}<br>
						<span class="text-stone-500"
							>dibuat {fmt(token.createdAt)} · terakhir dipakai {fmt(token.lastUsedAt)}</span
						></span
					>
					{#if token.active}
						<form method="POST" action="?/token-cabut">
							<input type="hidden" name="id" value={token.id}>
							<button type="submit" class={smallButton}>Cabut</button>
						</form>
					{/if}
				</li>
			{:else}
				<li class="text-stone-500">Belum ada token.</li>
			{/each}
		</ul>
	</details>

	<details class={sectionClass}>
		<summary class="min-h-11 cursor-pointer font-semibold">Akses per profil</summary>
		<p class="mt-2 text-sm text-stone-500">
			Admin melihat semua. Member/viewer hanya profil yang diberikan di sini.
		</p>
		<form method="POST" action="?/akses-beri" class="mt-3 space-y-3">
			<select name="userId" required class={inputClass} aria-label="Pengguna">
				{#each data.users as user (user.id)}
					<option value={user.id}>{user.email} ({user.role})</option>
				{/each}
			</select>
			<select name="profileId" required class={inputClass} aria-label="Profil">
				{#each data.profiles as profile (profile.id)}
					<option value={profile.id}>{profile.email}</option>
				{/each}
			</select>
			<select name="role" class={inputClass} aria-label="Peran akses">
				<option value="viewer">Viewer</option>
				<option value="member">Member</option>
			</select>
			<button type="submit" class={buttonClass}>Beri akses</button>
		</form>
		<ul class="mt-4 space-y-2 text-sm">
			{#each data.access as row (`${row.userId}-${row.profileId}`)}
				<li
					class="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 dark:border-stone-800"
				>
					<span>{userEmail(row.userId)} → {profileEmail(row.profileId)} · {row.role}</span>
					<form method="POST" action="?/akses-cabut">
						<input type="hidden" name="userId" value={row.userId}>
						<input type="hidden" name="profileId" value={row.profileId}>
						<button type="submit" class={smallButton}>Cabut</button>
					</form>
				</li>
			{:else}
				<li class="text-stone-500">Belum ada akses per profil.</li>
			{/each}
		</ul>
	</details>

	<section class={sectionClass}>
		<h2 class="font-semibold">Status kanal, outbox, dan backup</h2>
		<ul class="mt-3 space-y-1 text-sm">
			<li>
				Push: {data.overview.channels.push ? 'aktif' : 'belum dikonfigurasi (VAPID)'} ·
				{data.overview.channels.pushSubscriptions} perangkat terdaftar
			</li>
			<li>Telegram: {data.overview.channels.telegram ? 'aktif' : 'belum dikonfigurasi'}</li>
			<li>Email: {data.overview.channels.email ? 'aktif' : 'belum dikonfigurasi'}</li>
			<li>
				Outbox: {data.overview.outbox.total} baris
				{#each Object.entries(data.overview.outbox.byState) as [state, count] (state)}
					· {state} {count}
				{/each}
			</li>
			<li>Sweep terakhir: {data.overview.backup.lastSweepAt ?? 'belum pernah'}</li>
			<li>Pengiriman terakhir: {data.overview.backup.lastOutboxAt ?? 'belum pernah'}</li>
			<li>
				Litestream:
				{data.overview.backup.litestreamConfigured ? 'terkonfigurasi' : 'belum dikonfigurasi'} ·
				backup terakhir {data.overview.backup.lastBackupAt ?? 'tidak diketahui'} · uji restore
				{data.overview.backup.lastRestoreTestAt ?? 'belum pernah'}
			</li>
		</ul>
		{#if data.overview.outbox.recent.length > 0}
			<h3 class="mt-4 text-sm font-semibold">Pengiriman terbaru</h3>
			<ul class="mt-2 space-y-1 text-sm text-stone-600 dark:text-stone-300">
				{#each data.overview.outbox.recent as row (row.id)}
					<li>
						{fmt(row.createdAt)} · {row.channel} · {row.state} · percobaan
						{row.attempts}{row.lastError ? ` · ${row.lastError}` : ''}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<details class={sectionClass}>
		<summary class="min-h-11 cursor-pointer font-semibold">Audit log</summary>
		<ul class="mt-3 space-y-1 text-sm">
			{#each data.overview.audit as row (row.id)}
				<li>
					{fmt(row.createdAt)} · {row.action}{row.target ? ` · ${row.target}` : ''}{row.detail
						? ` · ${row.detail}`
						: ''}
				</li>
			{:else}
				<li class="text-stone-500">Belum ada catatan audit.</li>
			{/each}
		</ul>
	</details>
</div>
