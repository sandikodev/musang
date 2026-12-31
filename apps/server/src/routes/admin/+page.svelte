<script lang="ts">
import ActionForm from '#lib/ui/ActionForm.svelte';
import ConfirmAction from '#lib/ui/ConfirmAction.svelte';
import CopyButton from '#lib/ui/CopyButton.svelte';
import { channelLabel, formatTimestamp, outboxStateLabel } from '#lib/ui/format';
import type { ActionData, PageData } from './$types';

let { data, form }: { data: PageData; form: ActionData } = $props();

const userEmail = (id: string) => data.users.find((user) => user.id === id)?.email ?? id;
const profileEmail = (id: string) =>
	data.profiles.find((profile) => profile.id === id)?.email ?? id;
const inputClass =
	'min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900';
const buttonClass =
	'min-h-11 rounded-xl bg-teal-700 px-4 font-semibold text-white disabled:opacity-50';
const labelClass = 'mb-1 block text-sm font-medium';
const sectionClass =
	'rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800';
</script>

<h1 class="mb-1 text-2xl font-bold">Admin</h1>
<p class="mb-5 text-sm text-stone-500 dark:text-stone-400">
	Undangan, token check-in, akses profil, dan status pengiriman alert.
</p>

{#if form?.error}
	<p
		role="alert"
		class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
	>
		{form.error}
	</p>
{/if}
{#if form?.notice}
	<div
		class="mb-4 rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100"
	>
		<p role="status">{form.notice}</p>
		{#if form.secretOnce}
			<p
				id="secret-once"
				class="mt-2 break-all whitespace-pre-line rounded-lg bg-white/70 p-2 font-mono text-xs dark:bg-black/30"
			>
				{form.secretOnce}
			</p>
			<div class="mt-2">
				<CopyButton text={form.secretOnce} label="Salin secret" targetId="secret-once" />
			</div>
		{/if}
	</div>
{/if}

<div class="space-y-4">
	<details class={sectionClass} open>
		<summary class="flex min-h-11 cursor-pointer items-center font-semibold">Tambah akun</summary>
		<ActionForm action="?/akun-tambah" class="mt-3 space-y-3">
			{#snippet children(pending)}
				<label class="block">
					<span class={labelClass}>Tempel daftar email, satu per baris</span>
					<textarea name="emails" rows="4" required class={inputClass}></textarea>
				</label>
				<button type="submit" disabled={pending} class={buttonClass}>
					{pending ? 'Menambahkan…' : 'Tambahkan'}
				</button>
			{/snippet}
		</ActionForm>
	</details>

	<details class={sectionClass} open>
		<summary class="flex min-h-11 cursor-pointer items-center font-semibold">
			Undangan pengguna
		</summary>
		<ActionForm action="?/undangan-buat" class="mt-3 space-y-3">
			{#snippet children(pending)}
				<label class="block">
					<span class={labelClass}>Email yang diundang</span>
					<input
						name="email"
						type="email"
						required
						placeholder="email@contoh.id"
						class={inputClass}
					>
				</label>
				<label class="block">
					<span class={labelClass}>Peran</span>
					<select name="role" class={inputClass}>
						<option value="member">Member</option>
						<option value="viewer">Viewer</option>
						<option value="admin">Admin</option>
					</select>
				</label>
				<button type="submit" disabled={pending} class={buttonClass}>
					{pending ? 'Membuat undangan…' : 'Buat undangan 24 jam'}
				</button>
			{/snippet}
		</ActionForm>
		<ActionForm action="?/undangan-massal" class="mt-4 space-y-3">
			{#snippet children(pending)}
				<label class="block">
					<span class={labelClass}>
						Atau undangan massal: tempel daftar email, satu per baris. Email yang sudah jadi
						pengguna atau masih punya undangan aktif dilewati; tautan hasil hanya tampil sekali.
					</span>
					<textarea name="emails" rows="4" required class={inputClass}></textarea>
				</label>
				<label class="block">
					<span class={labelClass}>Peran undangan massal</span>
					<select name="role" class={inputClass}>
						<option value="member">Member</option>
						<option value="viewer">Viewer</option>
						<option value="admin">Admin</option>
					</select>
				</label>
				<button type="submit" disabled={pending} class={buttonClass}>
					{pending ? 'Membuat undangan…' : 'Buat undangan massal'}
				</button>
			{/snippet}
		</ActionForm>
		<ul class="mt-4 space-y-2 text-sm">
			{#each data.invites as invite (invite.id)}
				<li class="border-t border-stone-100 pt-2 dark:border-stone-800">
					<span>
						{invite.email} · {invite.role} · <strong>{invite.status}</strong><br>
						<span class="text-stone-500 tabular-nums dark:text-stone-400">
							kedaluwarsa {formatTimestamp(invite.expiresAt)}
						</span>
					</span>
					{#if invite.status === 'aktif'}
						<ConfirmAction
							action="?/undangan-cabut"
							label="Cabut undangan…"
							confirmLabel="Ya, cabut undangan"
							description="Tautan undangan untuk {invite.email} langsung tidak berlaku. Tindakan ini tidak bisa dibatalkan."
						>
							<input type="hidden" name="id" value={invite.id}>
						</ConfirmAction>
					{/if}
				</li>
			{:else}
				<li class="text-stone-500 dark:text-stone-400">Belum ada undangan.</li>
			{/each}
		</ul>
	</details>

	<details class={sectionClass}>
		<summary class="flex min-h-11 cursor-pointer items-center font-semibold">
			Token check-in per akun
		</summary>
		<ActionForm action="?/token-buat" class="mt-3 space-y-3">
			{#snippet children(pending)}
				<label class="block">
					<span class={labelClass}>Profil akun</span>
					<select name="profileId" required class={inputClass}>
						{#each data.profiles as profile (profile.id)}
							<option value={profile.id}>{profile.email}</option>
						{/each}
					</select>
				</label>
				<button type="submit" disabled={pending} class={buttonClass}>
					{pending ? 'Membuat token…' : 'Buat token'}
				</button>
			{/snippet}
		</ActionForm>
		<div class="mt-4 border-t border-stone-100 pt-2 dark:border-stone-800">
			<ConfirmAction
				action="?/token-rotasi"
				label="Rotasi token (cabut yang lama)…"
				confirmLabel="Ya, rotasi token"
				description="Semua token lama profil terpilih langsung dicabut dan diganti token baru yang hanya tampil sekali. Klien check-in yang memakai token lama akan berhenti sampai diperbarui."
				summaryClass="text-stone-700 dark:text-stone-200"
			>
				<label class="block">
					<span class={labelClass}>Profil yang tokennya dirotasi</span>
					<select name="profileId" required class={inputClass}>
						{#each data.profiles as profile (profile.id)}
							<option value={profile.id}>{profile.email}</option>
						{/each}
					</select>
				</label>
			</ConfirmAction>
		</div>
		<ul class="mt-4 space-y-2 text-sm">
			{#each data.tokens as token (token.id)}
				<li class="border-t border-stone-100 pt-2 dark:border-stone-800">
					<span>
						{token.profileEmail} · {token.active ? 'aktif' : 'tidak aktif'}<br>
						<span class="text-stone-500 tabular-nums dark:text-stone-400">
							dibuat {formatTimestamp(token.createdAt)} · terakhir dipakai
							{formatTimestamp(token.lastUsedAt)}
						</span>
					</span>
					{#if token.active}
						<ConfirmAction
							action="?/token-cabut"
							label="Cabut token…"
							confirmLabel="Ya, cabut token"
							description="Token check-in {token.profileEmail} ini langsung mati. Akun itu tidak bisa check-in lagi sampai dibuatkan token baru."
						>
							<input type="hidden" name="id" value={token.id}>
						</ConfirmAction>
					{/if}
				</li>
			{:else}
				<li class="text-stone-500 dark:text-stone-400">Belum ada token.</li>
			{/each}
		</ul>
	</details>

	<details class={sectionClass}>
		<summary class="flex min-h-11 cursor-pointer items-center font-semibold">
			Akses per profil
		</summary>
		<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
			Admin melihat semua. Member/viewer hanya profil yang diberikan di sini.
		</p>
		<ActionForm action="?/akses-beri" class="mt-3 space-y-3">
			{#snippet children(pending)}
				<label class="block">
					<span class={labelClass}>Pengguna</span>
					<select name="userId" required class={inputClass}>
						{#each data.users as user (user.id)}
							<option value={user.id}>{user.email} ({user.role})</option>
						{/each}
					</select>
				</label>
				<label class="block">
					<span class={labelClass}>Profil akun</span>
					<select name="profileId" required class={inputClass}>
						{#each data.profiles as profile (profile.id)}
							<option value={profile.id}>{profile.email}</option>
						{/each}
					</select>
				</label>
				<label class="block">
					<span class={labelClass}>Peran akses</span>
					<select name="role" class={inputClass}>
						<option value="viewer">Viewer</option>
						<option value="member">Member</option>
					</select>
				</label>
				<button type="submit" disabled={pending} class={buttonClass}>
					{pending ? 'Memberi akses…' : 'Beri akses'}
				</button>
			{/snippet}
		</ActionForm>
		<ul class="mt-4 space-y-2 text-sm">
			{#each data.access as row (`${row.userId}-${row.profileId}`)}
				<li class="border-t border-stone-100 pt-2 dark:border-stone-800">
					<span>{userEmail(row.userId)} → {profileEmail(row.profileId)} · {row.role}</span>
					<ConfirmAction
						action="?/akses-cabut"
						label="Cabut akses…"
						confirmLabel="Ya, cabut akses"
						description="{userEmail(row.userId)} langsung kehilangan akses ke profil {profileEmail(
							row.profileId
						)}."
					>
						<input type="hidden" name="userId" value={row.userId}>
						<input type="hidden" name="profileId" value={row.profileId}>
					</ConfirmAction>
				</li>
			{:else}
				<li class="text-stone-500 dark:text-stone-400">Belum ada akses per profil.</li>
			{/each}
		</ul>
	</details>

	<section class={sectionClass}>
		<h2 class="font-semibold">Status kanal, antrean kirim, dan backup</h2>
		<ul class="mt-3 space-y-1 text-sm tabular-nums">
			<li>
				Push: {data.overview.channels.push ? 'aktif' : 'belum dikonfigurasi (VAPID)'} ·
				{data.overview.channels.pushSubscriptions} perangkat terdaftar
			</li>
			<li>Telegram: {data.overview.channels.telegram ? 'aktif' : 'belum dikonfigurasi'}</li>
			<li>Email: {data.overview.channels.email ? 'aktif' : 'belum dikonfigurasi'}</li>
			<li>
				Antrean kirim alert: {data.overview.outbox.total} baris
				{#each Object.entries(data.overview.outbox.byState) as [state, count] (state)}
					· {outboxStateLabel(state)} {count}
				{/each}
			</li>
			<li>Pemeriksaan alert terakhir: {formatTimestamp(data.overview.backup.lastSweepAt)}</li>
			<li>Pengiriman terakhir: {formatTimestamp(data.overview.backup.lastOutboxAt)}</li>
			<li>
				Backup Litestream:
				{data.overview.backup.litestreamConfigured ? 'terkonfigurasi' : 'belum dikonfigurasi'} ·
				backup terakhir
				{data.overview.backup.lastBackupAt
					? formatTimestamp(data.overview.backup.lastBackupAt)
					: 'tidak diketahui'}
				· uji restore
				{formatTimestamp(data.overview.backup.lastRestoreTestAt)}
			</li>
		</ul>
		{#if data.overview.outbox.recent.length > 0}
			<h3 class="mt-4 text-sm font-semibold">Pengiriman terbaru</h3>
			<ul class="mt-2 space-y-1 text-sm text-stone-600 tabular-nums dark:text-stone-300">
				{#each data.overview.outbox.recent as row (row.id)}
					<li>
						{formatTimestamp(row.createdAt)} · {channelLabel(row.channel)} ·
						{outboxStateLabel(row.state)} · percobaan
						{row.attempts}{row.lastError ? ` · galat terakhir: ${row.lastError}` : ''}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<details class={sectionClass}>
		<summary class="flex min-h-11 cursor-pointer items-center font-semibold">Audit log</summary>
		<ul class="mt-3 space-y-1 text-sm tabular-nums">
			{#each data.overview.audit as row (row.id)}
				<li>
					{formatTimestamp(row.createdAt)} · {row.action}{row.target
						? ` · ${row.target}`
						: ''}{row.detail ? ` · ${row.detail}` : ''}
				</li>
			{:else}
				<li class="text-stone-500 dark:text-stone-400">Belum ada catatan audit.</li>
			{/each}
		</ul>
	</details>
</div>
