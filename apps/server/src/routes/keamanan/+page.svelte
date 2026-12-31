<script lang="ts">
import { untrack } from 'svelte';
import { authClient } from '#lib/auth-client';
import Alert from '#lib/ui/Alert.svelte';
import Badge from '#lib/ui/Badge.svelte';
import Button from '#lib/ui/Button.svelte';
import CopyButton from '#lib/ui/CopyButton.svelte';
import Input from '#lib/ui/Input.svelte';
import { enhance, type SubmitFunction } from '$app/forms';
import type { PageData } from './$types';

let { data }: { data: PageData } = $props();

let pesan = $state('');
let galat = $state('');
// Nama aksi yang sedang berjalan (null = tidak ada) untuk pending state
// per tombol: semua tombol nonaktif, label tombol aktif berubah.
let sibukAksi = $state<string | null>(null);
let konfirmasiHapusPasskey = $state<string | null>(null);
let konfirmasiMatikanTotp = $state(false);
let konfirmasiBackupCodes = $state(false);
let kataSandi = $state('');
let kataSandiBaru = $state('');
let kodeTotp = $state('');
let namaPasskey = $state('');
let totpUri = $state('');
let qrSvg = $state('');
let backupCodes = $state<string[]>([]);
let pushAktif = $state(untrack(() => data.pushSubscriptions.length > 0));

const sectionClass = 'ui-card p-4 sm:p-5';

function tampilkan(
	hasil: { error?: { message?: string | undefined } | null | undefined },
	sukses: string
): boolean {
	if (hasil.error) {
		galat = hasil.error.message ?? 'Permintaan gagal.';
		return false;
	}
	galat = '';
	pesan = sukses;
	return true;
}

async function gantiKataSandi() {
	sibukAksi = 'ganti-sandi';
	try {
		const hasil = await authClient.changePassword({
			currentPassword: kataSandi,
			newPassword: kataSandiBaru,
			revokeOtherSessions: true
		});
		if (tampilkan(hasil, 'Kata sandi diganti. Sesi lain dikeluarkan.')) {
			kataSandi = '';
			kataSandiBaru = '';
		}
	} finally {
		sibukAksi = null;
	}
}

async function tambahPasskey() {
	sibukAksi = 'tambah-passkey';
	try {
		const nama = namaPasskey.trim();
		const hasil = await authClient.passkey.addPasskey(nama ? { name: nama } : undefined);
		if (tampilkan(hasil, 'Passkey ditambahkan. Muat ulang halaman untuk melihat daftarnya.')) {
			namaPasskey = '';
		}
	} catch {
		galat = 'Pendaftaran passkey dibatalkan atau tidak didukung perangkat ini.';
	} finally {
		sibukAksi = null;
	}
}

async function hapusPasskey(id: string) {
	sibukAksi = 'hapus-passkey';
	try {
		const hasil = await authClient.passkey.deletePasskey({ id });
		if (tampilkan(hasil, 'Passkey dihapus. Muat ulang halaman untuk memperbarui daftar.')) {
			konfirmasiHapusPasskey = null;
		}
	} finally {
		sibukAksi = null;
	}
}

// Mulai TOTP lewat action server: QR dirender server, library QR tidak
// masuk bundle client. Hasil action mengisi state yang sama seperti dulu.
const mulaiTotpEnhance: SubmitFunction = () => {
	sibukAksi = 'mulai-totp';
	galat = '';
	return async ({ result, update }) => {
		sibukAksi = null;
		if (result.type === 'success' && result.data) {
			totpUri = String(result.data.totpUri ?? '');
			qrSvg = String(result.data.qrSvg ?? '');
			backupCodes = Array.isArray(result.data.backupCodes)
				? (result.data.backupCodes as string[])
				: [];
			pesan = 'Pindai QR, simpan backup code, lalu verifikasi kode TOTP.';
		} else if (result.type === 'failure') {
			galat = String(result.data?.error ?? 'Gagal menyiapkan TOTP.');
		}
		await update({ reset: false });
	};
};

async function verifikasiTotp() {
	sibukAksi = 'verifikasi-totp';
	try {
		const hasil = await authClient.twoFactor.verifyTotp({ code: kodeTotp.trim() });
		if (tampilkan(hasil, 'TOTP aktif. Login berikutnya akan meminta kode TOTP.')) {
			totpUri = '';
			backupCodes = [];
			kodeTotp = '';
			kataSandi = '';
		}
	} finally {
		sibukAksi = null;
	}
}

async function matikanTotp() {
	sibukAksi = 'matikan-totp';
	try {
		const hasil = await authClient.twoFactor.disable({ password: kataSandi });
		if (tampilkan(hasil, 'TOTP dimatikan.')) {
			kataSandi = '';
			konfirmasiMatikanTotp = false;
		}
	} finally {
		sibukAksi = null;
	}
}

async function buatBackupCodes() {
	sibukAksi = 'backup-codes';
	try {
		const hasil = await authClient.twoFactor.generateBackupCodes({ password: kataSandi });
		if (tampilkan(hasil, 'Backup code baru dibuat. Simpan sekarang, hanya tampil sekali.')) {
			backupCodes = hasil.data?.backupCodes ?? [];
			konfirmasiBackupCodes = false;
		}
	} finally {
		sibukAksi = null;
	}
}

function urlBase64ToUint8Array(value: string): Uint8Array {
	const padded = value.padEnd(Math.ceil(value.length / 4) * 4, '=');
	const binary = atob(padded.replaceAll('-', '+').replaceAll('_', '/'));
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

async function aktifkanPush() {
	sibukAksi = 'aktifkan-push';
	galat = '';
	try {
		if (!data.vapidPublicKey) throw new Error('Push belum dikonfigurasi admin (VAPID).');
		if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
			throw new Error('Browser ini tidak mendukung Web Push.');
		}
		const izin = await Notification.requestPermission();
		if (izin !== 'granted') throw new Error('Izin notifikasi tidak diberikan.');
		const registration = await navigator.serviceWorker.ready;
		const subscription = await registration.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: urlBase64ToUint8Array(data.vapidPublicKey) as BufferSource
		});
		const response = await fetch('/api/push/subscribe', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(subscription.toJSON())
		});
		if (!response.ok) throw new Error('Server menolak pendaftaran push.');
		pushAktif = true;
		pesan = 'Notifikasi push aktif di perangkat ini.';
	} catch (error) {
		galat = error instanceof Error ? error.message : 'Gagal mengaktifkan push.';
	} finally {
		sibukAksi = null;
	}
}

async function matikanPush() {
	sibukAksi = 'matikan-push';
	galat = '';
	try {
		const registration = await navigator.serviceWorker.ready;
		const subscription = await registration.pushManager.getSubscription();
		if (subscription) {
			await fetch('/api/push/subscribe', {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ endpoint: subscription.endpoint })
			});
			await subscription.unsubscribe();
		}
		pushAktif = false;
		pesan = 'Notifikasi push dimatikan di perangkat ini.';
	} catch (error) {
		galat = error instanceof Error ? error.message : 'Gagal mematikan push.';
	} finally {
		sibukAksi = null;
	}
}

const secretTotp = $derived(totpUri ? (new URL(totpUri).searchParams.get('secret') ?? '') : '');
const bagian = $derived([
	{
		id: 'passkey',
		label: 'Passkey',
		aktif: data.passkeys.length > 0,
		status: `${data.passkeys.length} terdaftar`
	},
	{
		id: 'totp',
		label: 'TOTP',
		aktif: data.twoFactorEnabled,
		status: data.twoFactorEnabled ? 'Aktif' : 'Belum aktif'
	},
	{
		id: 'push',
		label: 'Notifikasi push',
		aktif: pushAktif,
		status: pushAktif ? 'Aktif' : 'Belum aktif'
	}
]);
</script>

<div class="mx-auto max-w-3xl">
	<h1 class="text-2xl font-extrabold tracking-tight sm:text-3xl">Keamanan akun</h1>
	<p class="mt-1 text-sm text-fg-muted">{data.email}</p>
	<nav aria-label="Bagian keamanan" class="mt-4 flex flex-wrap gap-1.5">
		{#each bagian as item (item.id)}
			<a
				href="#{item.id}"
				class="flex min-h-11 items-center gap-2 rounded-full bg-raised px-3.5 text-sm font-medium ring-1 ring-line"
			>
				{item.label}
				<Badge tone={item.aktif ? 'aman' : 'netral'} label={item.status} />
			</a>
		{/each}
	</nav>

	<div aria-live="polite" class="mt-4">
		{#if galat}
			<Alert tone="danger">{galat}</Alert>
		{/if}
		{#if pesan}
			<Alert tone="success">{pesan}</Alert>
		{/if}
	</div>

	<div class="mt-4 space-y-4">
		<section id="kata-sandi" aria-labelledby="judul-kata-sandi" class="{sectionClass} scroll-mt-24">
			<h2 id="judul-kata-sandi" class="text-lg font-bold">Kata sandi</h2>
			<p class="mt-1 text-sm text-fg-muted">
				Jalur masuk utama Musang. Ganti di sini; sesi di perangkat lain dikeluarkan.
			</p>
			<div class="mt-3 grid gap-3">
				<Input
					label="Kata sandi saat ini"
					type="password"
					autocomplete="current-password"
					bind:value={kataSandi}
				/>
				<Input
					label="Kata sandi baru"
					type="password"
					autocomplete="new-password"
					minlength={12}
					hint="Minimal 12 karakter."
					bind:value={kataSandiBaru}
				/>
				<Button
					disabled={sibukAksi !== null || !kataSandi || kataSandiBaru.length < 12}
					onclick={gantiKataSandi}
				>
					{sibukAksi === 'ganti-sandi' ? 'Mengganti…' : 'Ganti kata sandi'}
				</Button>
			</div>
		</section>

		<section id="passkey" aria-labelledby="judul-passkey" class="{sectionClass} scroll-mt-24">
			<h2 id="judul-passkey" class="text-lg font-bold">Passkey</h2>
			<p class="mt-1 text-sm text-fg-muted">
				Masuk tanpa kata sandi memakai sidik jari, wajah, atau kunci keamanan.
			</p>
			<ul class="mt-3 space-y-2 text-sm">
				{#each data.passkeys as passkey (passkey.id)}
					<li class="border-t border-line pt-2">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<span>
								{passkey.name} · {passkey.deviceType}{passkey.backedUp ? ' · tersinkron' : ''}
							</span>
							{#if konfirmasiHapusPasskey !== passkey.id}
								<Button
									variant="ghost"
									class="text-danger"
									disabled={sibukAksi !== null}
									onclick={() => (konfirmasiHapusPasskey = passkey.id)}
									>Hapus…</Button
								>
							{/if}
						</div>
						{#if konfirmasiHapusPasskey === passkey.id}
							<div class="mt-1 space-y-3 rounded-xl bg-danger/10 p-3">
								<p class="text-sm text-danger">
									Hapus passkey “{passkey.name}”? Perangkat itu tidak bisa lagi masuk dengan passkey
									ini. Tindakan ini tidak bisa dibatalkan.
								</p>
								<div class="flex flex-wrap gap-2">
									<Button
										disabled={sibukAksi !== null}
										onclick={() => hapusPasskey(passkey.id)}
										variant="danger"
									>
										{sibukAksi === 'hapus-passkey' ? 'Menghapus…' : 'Ya, hapus passkey'}
									</Button>
									<Button
										disabled={sibukAksi !== null}
										onclick={() => (konfirmasiHapusPasskey = null)}
										variant="secondary"
									>
										Batal
									</Button>
								</div>
							</div>
						{/if}
					</li>
				{:else}
					<li class="text-fg-muted">Belum ada passkey.</li>
				{/each}
			</ul>
			<div class="mt-3 space-y-3">
				<Input
					label="Nama perangkat (opsional)"
					bind:value={namaPasskey}
					placeholder="mis. HP utama"
				/>
				<Button disabled={sibukAksi !== null} onclick={tambahPasskey} variant="primary">
					{sibukAksi === 'tambah-passkey' ? 'Menambah passkey…' : 'Tambah passkey'}
				</Button>
			</div>
		</section>

		<section id="totp" aria-labelledby="judul-totp" class="{sectionClass} scroll-mt-24">
			<h2 id="judul-totp" class="flex flex-wrap items-center gap-2 text-lg font-bold">
				TOTP
				<Badge
					tone={data.twoFactorEnabled ? 'aman' : 'netral'}
					label={data.twoFactorEnabled ? 'Aktif' : 'Belum aktif'}
				/>
			</h2>
			<p class="mt-1 text-sm text-fg-muted">
				Kode sekali pakai dari aplikasi autentikator. Aksi TOTP butuh kata sandi Anda.
			</p>
			<form
				method="POST"
				action="?/totp-mulai"
				{@attach enhance(mulaiTotpEnhance)}
				class="mt-3 space-y-3"
			>
				<Input
					label="Kata sandi (untuk aksi TOTP)"
					name="password"
					bind:value={kataSandi}
					type="password"
					autocomplete="current-password"
				/>
				{#if !data.twoFactorEnabled && !totpUri}
					<Button type="submit" disabled={sibukAksi !== null || !kataSandi} variant="primary">
						{sibukAksi === 'mulai-totp' ? 'Menyiapkan TOTP…' : 'Mulai aktifkan TOTP'}
					</Button>
				{/if}
				{#if totpUri}
					<div class="rounded-xl bg-raised p-3 bg-raised">
						<!-- QR dirender server dari URI TOTP milik sesi ini. -->
						{@html qrSvg}
					</div>
					<p class="break-all text-sm">Secret manual: <code id="secret-totp">{secretTotp}</code></p>
					<CopyButton text={secretTotp} label="Salin secret TOTP" targetId="secret-totp" />
					<Input
						label="Kode 6 digit dari autentikator"
						bind:value={kodeTotp}
						inputmode="numeric"
						autocomplete="one-time-code"
					/>
					<Button
						disabled={sibukAksi !== null || !kodeTotp}
						onclick={verifikasiTotp}
						variant="primary"
					>
						{sibukAksi === 'verifikasi-totp' ? 'Memverifikasi…' : 'Verifikasi dan aktifkan'}
					</Button>
				{/if}
				{#if backupCodes.length > 0}
					<div class="rounded-xl bg-warning/10 p-3 text-sm text-warning">
						<p class="font-semibold">Backup code — simpan sekarang, hanya tampil sekali:</p>
						<ul id="backup-codes" class="mt-2 grid grid-cols-2 gap-1 font-mono">
							{#each backupCodes as code (code)}
								<li>{code}</li>
							{/each}
						</ul>
						<div class="mt-2">
							<CopyButton
								text={backupCodes.join('\n')}
								label="Salin semua backup code"
								targetId="backup-codes"
							/>
						</div>
					</div>
				{/if}
				{#if data.twoFactorEnabled}
					{#if konfirmasiBackupCodes}
						<div class="space-y-3 rounded-xl bg-warning/10 p-3">
							<p class="text-sm text-warning">
								Buat backup code baru? Backup code lama langsung tidak berlaku. Kode baru hanya
								tampil sekali.
							</p>
							<div class="flex flex-wrap gap-2">
								<Button
									disabled={sibukAksi !== null || !kataSandi}
									onclick={buatBackupCodes}
									variant="primary"
								>
									{sibukAksi === 'backup-codes' ? 'Membuat kode…' : 'Ya, buat kode baru'}
								</Button>
								<Button
									disabled={sibukAksi !== null}
									onclick={() => (konfirmasiBackupCodes = false)}
									variant="secondary"
								>
									Batal
								</Button>
							</div>
						</div>
					{:else if konfirmasiMatikanTotp}
						<div class="space-y-3 rounded-xl bg-danger/10 p-3">
							<p class="text-sm text-danger">
								Matikan TOTP? Login berikutnya tidak lagi meminta kode autentikator, jadi akun hanya
								dilindungi kata sandi (dan passkey bila ada).
							</p>
							<div class="flex flex-wrap gap-2">
								<Button
									disabled={sibukAksi !== null || !kataSandi}
									onclick={matikanTotp}
									variant="danger"
								>
									{sibukAksi === 'matikan-totp' ? 'Mematikan TOTP…' : 'Ya, matikan TOTP'}
								</Button>
								<Button
									disabled={sibukAksi !== null}
									onclick={() => (konfirmasiMatikanTotp = false)}
									variant="secondary"
								>
									Batal
								</Button>
							</div>
						</div>
					{:else}
						<div class="flex flex-wrap gap-2">
							<Button
								disabled={sibukAksi !== null || !kataSandi}
								onclick={() => (konfirmasiBackupCodes = true)}
								variant="primary"
							>
								Buat backup code baru…
							</Button>
							<Button
								variant="secondary"
								class="text-danger ring-1 ring-danger"
								disabled={sibukAksi !== null || !kataSandi}
								onclick={() => (konfirmasiMatikanTotp = true)}
								>Matikan TOTP…</Button
							>
						</div>
					{/if}
				{/if}
			</form>
		</section>

		<section id="push" aria-labelledby="judul-push" class="{sectionClass} scroll-mt-24">
			<h2 id="judul-push" class="text-lg font-bold">Notifikasi push</h2>
			<p class="mt-1 text-sm text-fg-muted">
				{#if data.vapidPublicKey}
					{pushAktif
						? 'Perangkat ini terdaftar untuk alert kuota kritis.'
						: 'Aktifkan untuk menerima alert kuota kritis di perangkat ini.'}
				{:else}
					Belum dikonfigurasi admin (kunci VAPID belum diisi).
				{/if}
			</p>
			<div class="mt-3">
				{#if pushAktif}
					<Button disabled={sibukAksi !== null} onclick={matikanPush} variant="primary">
						{sibukAksi === 'matikan-push' ? 'Mematikan push…' : 'Matikan push di perangkat ini'}
					</Button>
				{:else}
					<Button
						disabled={sibukAksi !== null || !data.vapidPublicKey}
						onclick={aktifkanPush}
						variant="primary"
					>
						{sibukAksi === 'aktifkan-push' ? 'Mengaktifkan push…' : 'Aktifkan push'}
					</Button>
				{/if}
			</div>
		</section>
	</div>
</div>
