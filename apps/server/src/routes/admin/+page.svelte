<script lang="ts">
import ActionForm from '#lib/ui/ActionForm.svelte';
import Alert from '#lib/ui/Alert.svelte';
import Badge from '#lib/ui/Badge.svelte';
import Button from '#lib/ui/Button.svelte';
import Card from '#lib/ui/Card.svelte';
import ConfirmAction from '#lib/ui/ConfirmAction.svelte';
import CopyButton from '#lib/ui/CopyButton.svelte';
import { channelLabel, formatTimestamp, outboxStateLabel } from '#lib/ui/format';
import Input from '#lib/ui/Input.svelte';
import Select from '#lib/ui/Select.svelte';
import Textarea from '#lib/ui/Textarea.svelte';
import type { ActionData, PageData } from './$types';

let { data, form }: { data: PageData; form: ActionData } = $props();

const userEmail = (id: string) => data.users.find((user) => user.id === id)?.email ?? id;
const profileEmail = (id: string) =>
	data.profiles.find((profile) => profile.id === id)?.email ?? id;

const groups = [
	{ id: 'ringkasan', label: 'Ringkasan' },
	{ id: 'akun', label: 'Akun' },
	{ id: 'undangan', label: 'Undangan' },
	{ id: 'token', label: 'Token pairing' },
	{ id: 'persona', label: 'Persona bridge' },
	{ id: 'akses', label: 'Akses' },
	{ id: 'kanal', label: 'Kanal & outbox' },
	{ id: 'audit', label: 'Audit' }
] as const;
// Angka ringkasan dari agregat SQL server (seluruh data), bukan dari
// daftar tampilan yang dibatasi 200 baris.
const ringkasan = $derived([
	{ label: 'Akun dipantau', nilai: data.overview.summary.profiles },
	{ label: 'Pengguna', nilai: data.overview.summary.users },
	{ label: 'Undangan aktif', nilai: data.overview.summary.activeInvites },
	{ label: 'Token aktif', nilai: data.overview.summary.activeTokens },
	{ label: 'Antrean kirim', nilai: data.overview.outbox.total }
]);
const daftarTerpotong = $derived(
	data.invites.length >= 200 ||
		data.tokens.length >= 200 ||
		data.users.length >= 200 ||
		data.profiles.length >= 200
);
</script>

<div class="mx-auto max-w-4xl">
	<h1 class="text-2xl font-extrabold tracking-tight sm:text-3xl">Admin</h1>
	<p class="mt-1 text-sm text-fg-muted">
		Ruang mesin instance ini: akun, undangan, token pairing, akses, dan pengiriman alert.
	</p>

	<nav
		aria-label="Bagian admin"
		class="sticky top-16 z-[5] -mx-4 mt-4 flex gap-1.5 overflow-x-auto bg-surface/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6"
	>
		{#each groups as group (group.id)}
			<a
				href="#{group.id}"
				class="flex min-h-11 shrink-0 items-center rounded-full bg-raised px-3.5 text-sm font-medium whitespace-nowrap ring-1 ring-line hover:ring-line-strong"
			>
				{group.label}
			</a>
		{/each}
	</nav>

	<div aria-live="polite" class="mt-4">
		{#if form?.error}
			<Alert tone="danger">{form.error}</Alert>
		{/if}
		{#if form?.notice}
			<Alert tone="success">
				<p>{form.notice}</p>
				{#if form.secretOnce}
					<p
						id="secret-once"
						class="mt-2 rounded-lg bg-raised/70 p-2 font-mono text-xs break-all whitespace-pre-line"
					>
						{form.secretOnce}
					</p>
					<div class="mt-2">
						<CopyButton text={form.secretOnce} label="Salin secret" targetId="secret-once" />
					</div>
				{/if}
			</Alert>
		{/if}
	</div>

	<section id="ringkasan" aria-labelledby="judul-ringkasan" class="mt-6 scroll-mt-36">
		<h2 id="judul-ringkasan" class="text-lg font-bold">Ringkasan</h2>
		<div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
			{#each ringkasan as item (item.label)}
				<Card class="text-center">
					<p class="text-3xl font-extrabold tabular-nums">{item.nilai}</p>
					<p class="mt-1 text-xs font-medium text-fg-muted">{item.label}</p>
				</Card>
			{/each}
		</div>
		{#if daftarTerpotong}
			<p class="mt-2 text-sm text-fg-muted">
				Daftar di halaman ini dibatasi: menampilkan 200 terbaru per daftar. Angka ringkasan di atas
				tetap dihitung dari seluruh data.
			</p>
		{/if}
	</section>

	<section id="akun" aria-labelledby="judul-akun" class="mt-8 scroll-mt-36">
		<h2 id="judul-akun" class="text-lg font-bold">Akun</h2>
		<Card class="mt-3">
			<h3 class="font-semibold">Tambah akun yang dipantau</h3>
			<p class="mt-1 text-sm text-fg-muted">
				Email akun Muse yang kuotanya ingin dipantau bersama. Tanpa kata sandi, tanpa cookie.
			</p>
			<ActionForm action="?/akun-tambah" class="mt-3 space-y-3">
				{#snippet children(pending)}
					<Textarea label="Tempel daftar email, satu per baris" name="emails" required />
					<Button type="submit" disabled={pending}>
						{pending ? 'Menambahkan…' : 'Tambahkan'}
					</Button>
				{/snippet}
			</ActionForm>
		</Card>
	</section>

	<section id="undangan" aria-labelledby="judul-undangan" class="mt-8 scroll-mt-36">
		<h2 id="judul-undangan" class="text-lg font-bold">Undangan</h2>
		<Card class="mt-3">
			<h3 class="font-semibold">Undang pengguna</h3>
			<ActionForm action="?/undangan-buat" class="mt-3 space-y-3">
				{#snippet children(pending)}
					<div class="grid gap-3 sm:grid-cols-2">
						<Input
							label="Email yang diundang"
							name="email"
							type="email"
							required
							placeholder="email@contoh.id"
						/>
						<Select label="Peran" name="role">
							<option value="member">Member</option>
							<option value="viewer">Viewer</option>
							<option value="admin">Admin</option>
						</Select>
					</div>
					<Button type="submit" disabled={pending}>
						{pending ? 'Membuat undangan…' : 'Buat undangan 24 jam'}
					</Button>
				{/snippet}
			</ActionForm>
			<details class="mt-4 rounded-xl ring-1 ring-line">
				<summary class="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">
					Undangan massal
				</summary>
				<div class="px-3 pb-3">
					<ActionForm action="?/undangan-massal" class="space-y-3">
						{#snippet children(pending)}
							<Textarea
								label="Tempel daftar email, satu per baris"
								name="emails"
								required
								hint="Email yang sudah jadi pengguna atau masih punya undangan aktif dilewati; tautan hasil hanya tampil sekali."
							/>
							<Select label="Peran undangan massal" name="role">
								<option value="member">Member</option>
								<option value="viewer">Viewer</option>
								<option value="admin">Admin</option>
							</Select>
							<Button type="submit" disabled={pending}>
								{pending ? 'Membuat undangan…' : 'Buat undangan massal'}
							</Button>
						{/snippet}
					</ActionForm>
				</div>
			</details>
			<ul class="mt-4 grid gap-2 sm:grid-cols-2">
				{#each data.invites as invite (invite.id)}
					<li class="rounded-xl bg-sunken/60 p-3 text-sm">
						<p class="flex flex-wrap items-center gap-2">
							<span class="font-medium break-all">{invite.email}</span>
							<Badge tone={invite.status === 'aktif' ? 'aman' : 'netral'} label={invite.status} />
						</p>
						<p class="mt-1 text-fg-muted tabular-nums">
							Peran {invite.role} · kedaluwarsa {formatTimestamp(invite.expiresAt)}
						</p>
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
					<li class="text-sm text-fg-muted">Belum ada undangan.</li>
				{/each}
			</ul>
		</Card>
	</section>

	<section id="token" aria-labelledby="judul-token" class="mt-8 scroll-mt-36">
		<h2 id="judul-token" class="text-lg font-bold">Token pairing</h2>
		<Card class="mt-3">
			<p class="text-sm text-fg-muted">
				Token check-in per akun: klien akun melaporkan kuotanya dengan token ini. Secret hanya
				tampil sekali saat dibuat.
			</p>
			<ActionForm action="?/token-buat" class="mt-3 space-y-3">
				{#snippet children(pending)}
					<Select
						label="Profil akun"
						name="profileId"
						required
						disabled={data.profiles.length === 0}
						hint={data.profiles.length === 0 ? 'Belum ada profil; tambahkan akun dulu.' : undefined}
					>
						{#each data.profiles as profile (profile.id)}
							<option value={profile.id}>{profile.email}</option>
						{/each}
					</Select>
					<Button type="submit" disabled={pending}>
						{pending ? 'Membuat token…' : 'Buat token'}
					</Button>
				{/snippet}
			</ActionForm>
			<div class="mt-4 border-t border-line pt-2">
				<ConfirmAction
					action="?/token-rotasi"
					label="Rotasi token (cabut yang lama)…"
					confirmLabel="Ya, rotasi token"
					description="Semua token lama profil terpilih langsung dicabut dan diganti token baru yang hanya tampil sekali. Klien check-in yang memakai token lama akan berhenti sampai diperbarui."
					summaryClass="text-fg"
				>
					<Select label="Profil yang tokennya dirotasi" name="profileId" required>
						{#each data.profiles as profile (profile.id)}
							<option value={profile.id}>{profile.email}</option>
						{/each}
					</Select>
				</ConfirmAction>
			</div>
			<ul class="mt-4 grid gap-2 sm:grid-cols-2">
				{#each data.tokens as token (token.id)}
					<li class="rounded-xl bg-sunken/60 p-3 text-sm">
						<p class="flex flex-wrap items-center gap-2">
							<span class="font-medium break-all">{token.profileEmail}</span>
							<Badge
								tone={token.active ? 'aman' : 'netral'}
								label={token.active ? 'aktif' : 'tidak aktif'}
							/>
						</p>
						<p class="mt-1 text-fg-muted tabular-nums">
							Dibuat {formatTimestamp(token.createdAt)} · terakhir dipakai
							{formatTimestamp(token.lastUsedAt)}
						</p>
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
					<li class="text-sm text-fg-muted">Belum ada token.</li>
				{/each}
			</ul>
		</Card>
	</section>

	<section id="persona" aria-labelledby="judul-persona" class="mt-8 scroll-mt-36">
		<h2 id="judul-persona" class="text-lg font-bold">Persona bridge</h2>
		<Card class="mt-3">
			<p class="text-sm text-fg-muted">
				Kartu identitas tiap akun Muse untuk agent bridge. Persona tidak memberi izin baru; isi
				mailbox antar-akun tetap data tak tepercaya.
			</p>
			<ul class="mt-3 grid gap-2 sm:grid-cols-2">
				{#each data.personas as persona (persona.profileId)}
					<li class="rounded-xl bg-sunken/60 p-3 text-sm">
						<p class="font-medium">{persona.label}: {persona.name}</p>
						<p class="mt-1 text-fg-muted">
							{persona.role || 'tanpa peran'} · presence {persona.presence}
							{persona.registered ? '' : ' · belum terdaftar'}
						</p>
					</li>
				{:else}
					<li class="text-sm text-fg-muted">
						Belum ada profil akun, jadi belum ada persona. Tambahkan akun dulu di bagian Akun.
					</li>
				{/each}
			</ul>
			<ActionForm action="?/persona-seed" class="mt-4">
				{#snippet children(pending)}
					<Button type="submit" variant="secondary" busy={pending}>
						{pending ? 'Membuat persona…' : 'Buat persona dari label profil'}
					</Button>
					<p class="mt-1 text-sm text-fg-muted">
						Idempoten: profil tanpa persona mendapat nama dari labelnya (tanpa email penuh, peran
						kosong); persona yang sudah diatur tidak ditimpa.
					</p>
				{/snippet}
			</ActionForm>
			<ActionForm action="?/persona-simpan" class="mt-4 space-y-3">
				{#snippet children(pending)}
					<Select
						label="Profil akun"
						name="profileId"
						required
						disabled={data.profiles.length === 0}
						hint={data.profiles.length === 0 ? 'Belum ada profil; tambahkan akun dulu.' : undefined}
					>
						{#each data.profiles as profile (profile.id)}
							<option value={profile.id}>{profile.email}</option>
						{/each}
					</Select>
					<Input label="Nama persona" name="name" required />
					<Input label="Peran" name="role" />
					<Input label="Keahlian (pisah koma)" name="skills" />
					<Input label="Soul/gaya ringkas" name="soul" />
					<Input label="Cakupan memori" name="memoryScope" value="pribadi" />
					<Input label="Kemampuan (pisah koma)" name="capabilities" />
					<Select label="Trust" name="trust">
						<option value="rendah">rendah</option>
						<option value="sedang" selected>sedang</option>
						<option value="tinggi">tinggi</option>
					</Select>
					<Button type="submit" disabled={pending}>
						{pending ? 'Menyimpan…' : 'Simpan persona'}
					</Button>
				{/snippet}
			</ActionForm>
		</Card>
	</section>

	<section id="akses" aria-labelledby="judul-akses" class="mt-8 scroll-mt-36">
		<h2 id="judul-akses" class="text-lg font-bold">Akses</h2>
		<Card class="mt-3">
			<p class="text-sm text-fg-muted">
				Admin melihat semua profil. Member/viewer hanya profil yang diberikan di sini.
			</p>
			<ActionForm action="?/akses-beri" class="mt-3 space-y-3">
				{#snippet children(pending)}
					<div class="grid gap-3 sm:grid-cols-3">
						<Select label="Pengguna" name="userId" required>
							{#each data.users as user (user.id)}
								<option value={user.id}>{user.email} ({user.role})</option>
							{/each}
						</Select>
						<Select
							label="Profil akun"
							name="profileId"
							required
							disabled={data.profiles.length === 0}
							hint={data.profiles.length === 0
								? 'Belum ada profil; tambahkan akun dulu.'
								: undefined}
						>
							{#each data.profiles as profile (profile.id)}
								<option value={profile.id}>{profile.email}</option>
							{/each}
						</Select>
						<Select label="Peran akses" name="role">
							<option value="viewer">Viewer</option>
							<option value="member">Member</option>
						</Select>
					</div>
					<Button type="submit" disabled={pending}>
						{pending ? 'Memberi akses…' : 'Beri akses'}
					</Button>
				{/snippet}
			</ActionForm>
			<ul class="mt-4 grid gap-2 sm:grid-cols-2">
				{#each data.access as row (`${row.userId}-${row.profileId}`)}
					<li class="rounded-xl bg-sunken/60 p-3 text-sm">
						<p class="break-all">
							{userEmail(row.userId)} → {profileEmail(row.profileId)}
							<Badge tone="netral" label={row.role} />
						</p>
						<ConfirmAction
							action="?/akses-cabut"
							label="Cabut akses…"
							confirmLabel="Ya, cabut akses"
							description="{userEmail(
								row.userId
							)} langsung kehilangan akses ke profil {profileEmail(row.profileId)}."
						>
							<input type="hidden" name="userId" value={row.userId}>
							<input type="hidden" name="profileId" value={row.profileId}>
						</ConfirmAction>
					</li>
				{:else}
					<li class="text-sm text-fg-muted">Belum ada akses per profil.</li>
				{/each}
			</ul>
		</Card>
	</section>

	<section id="kanal" aria-labelledby="judul-kanal" class="mt-8 scroll-mt-36">
		<h2 id="judul-kanal" class="text-lg font-bold">Kanal &amp; outbox</h2>
		<Card class="mt-3">
			<ul class="grid gap-2 text-sm sm:grid-cols-3">
				<li class="rounded-xl bg-sunken/60 p-3">
					<p class="flex items-center gap-2 font-medium">
						Push
						<Badge
							tone={data.overview.channels.push ? 'aman' : 'netral'}
							label={data.overview.channels.push ? 'aktif' : 'belum dikonfigurasi'}
						/>
					</p>
					<p class="mt-1 text-fg-muted tabular-nums">
						{data.overview.channels.pushSubscriptions} perangkat terdaftar
					</p>
				</li>
				<li class="rounded-xl bg-sunken/60 p-3">
					<p class="flex items-center gap-2 font-medium">
						Telegram
						<Badge
							tone={data.overview.channels.telegram ? 'aman' : 'netral'}
							label={data.overview.channels.telegram ? 'aktif' : 'belum dikonfigurasi'}
						/>
					</p>
				</li>
				<li class="rounded-xl bg-sunken/60 p-3">
					<p class="flex items-center gap-2 font-medium">
						Email
						<Badge
							tone={data.overview.channels.email ? 'aman' : 'netral'}
							label={data.overview.channels.email ? 'aktif' : 'belum dikonfigurasi'}
						/>
					</p>
				</li>
			</ul>
			<dl class="mt-4 space-y-1 text-sm tabular-nums">
				<div class="flex flex-wrap gap-x-2">
					<dt class="font-medium">Antrean kirim alert:</dt>
					<dd>
						{data.overview.outbox.total} baris
						{#each Object.entries(data.overview.outbox.byState) as [state, count] (state)}
							· {outboxStateLabel(state)} {count}
						{/each}
					</dd>
				</div>
				<div class="flex flex-wrap gap-x-2">
					<dt class="font-medium">Pemeriksaan alert terakhir:</dt>
					<dd>{formatTimestamp(data.overview.backup.lastSweepAt)}</dd>
				</div>
				<div class="flex flex-wrap gap-x-2">
					<dt class="font-medium">Pengiriman terakhir:</dt>
					<dd>{formatTimestamp(data.overview.backup.lastOutboxAt)}</dd>
				</div>
				<div class="flex flex-wrap gap-x-2">
					<dt class="font-medium">Backup:</dt>
					<dd>
						{data.overview.backup.litestreamConfigured ? 'terkonfigurasi' : 'belum dikonfigurasi'} ·
						backup terakhir
						{data.overview.backup.lastBackupAt
							? formatTimestamp(data.overview.backup.lastBackupAt)
							: 'tidak diketahui'}
						· uji restore
						{formatTimestamp(data.overview.backup.lastRestoreTestAt)}
					</dd>
				</div>
			</dl>
			{#if data.overview.outbox.recent.length === 0}
				<p class="mt-4 text-sm text-fg-muted">
					Belum ada pengiriman alert tercatat. Antrean kosong berarti tidak ada alert yang menunggu
					atau gagal terkirim.
				</p>
			{/if}
			{#if data.overview.outbox.recent.length > 0}
				<h3 class="mt-4 text-sm font-semibold">Pengiriman terbaru</h3>
				<ul class="mt-2 space-y-2 text-sm tabular-nums">
					{#each data.overview.outbox.recent as row (row.id)}
						<li class="rounded-xl bg-sunken/60 p-3">
							<span class="font-medium">{channelLabel(row.channel)}</span>
							· {outboxStateLabel(row.state)} · percobaan {row.attempts}
							<span class="block text-fg-muted">
								{formatTimestamp(row.createdAt)}{row.lastError
									? ` · galat terakhir: ${row.lastError}`
									: ''}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</Card>
	</section>

	<section id="audit" aria-labelledby="judul-audit" class="mt-8 scroll-mt-36">
		<h2 id="judul-audit" class="text-lg font-bold">Audit</h2>
		<Card class="mt-3">
			<ul class="space-y-2 text-sm tabular-nums">
				{#each data.overview.audit as row (row.id)}
					<li class="border-b border-line/60 pb-2 last:border-0 last:pb-0">
						<span class="font-medium">{row.action}</span>
						{#if row.target}
							<span class="break-all"> · {row.target}</span>
						{/if}
						{#if row.detail}
							<span class="text-fg-muted"> · {row.detail}</span>
						{/if}
						<span class="block text-fg-muted">{formatTimestamp(row.createdAt)}</span>
					</li>
				{:else}
					<li class="text-fg-muted">Belum ada catatan audit.</li>
				{/each}
			</ul>
		</Card>
	</section>
</div>
