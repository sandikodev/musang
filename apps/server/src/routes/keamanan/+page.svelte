<script lang="ts">
import { untrack } from 'svelte';
import { renderSVG } from 'uqr';
import { authClient } from '#lib/auth-client';
import CopyButton from '#lib/ui/CopyButton.svelte';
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
let kodeTotp = $state('');
let namaPasskey = $state('');
let totpUri = $state('');
let backupCodes = $state<string[]>([]);
let pushAktif = $state(untrack(() => data.pushSubscriptions.length > 0));

const inputClass =
	'min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900';
const buttonClass =
	'min-h-11 rounded-xl bg-teal-700 px-4 font-semibold text-white disabled:opacity-50';
const sectionClass =
	'rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800';
const labelClass = 'mb-1 block text-sm font-medium';
const batalClass =
	'min-h-11 rounded-xl px-4 font-semibold ring-1 ring-stone-300 disabled:opacity-50 dark:ring-stone-600';
const bahayaClass =
	'min-h-11 rounded-xl bg-red-700 px-4 font-semibold text-white disabled:opacity-50';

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

async function mulaiTotp() {
	sibukAksi = 'mulai-totp';
	try {
		const hasil = await authClient.twoFactor.enable({ password: kataSandi, method: 'totp' });
		if (tampilkan(hasil, 'Pindai QR, simpan backup code, lalu verifikasi kode TOTP.')) {
			totpUri = hasil.data && 'totpURI' in hasil.data ? hasil.data.totpURI : '';
			backupCodes = hasil.data && 'backupCodes' in hasil.data ? hasil.data.backupCodes : [];
		}
	} finally {
		sibukAksi = null;
	}
}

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
</script>

<h1 class="mb-1 text-2xl font-bold">Keamanan akun</h1>
<p class="mb-5 text-sm text-stone-500 dark:text-stone-400">{data.email}</p>

{#if galat}
	<p
		role="alert"
		class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
	>
		{galat}
	</p>
{/if}
{#if pesan}
	<p
		role="status"
		class="mb-4 rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100"
	>
		{pesan}
	</p>
{/if}

<div class="space-y-4">
	<section class={sectionClass}>
		<h2 class="font-semibold">Passkey</h2>
		<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
			Masuk tanpa kata sandi memakai sidik jari, wajah, atau kunci keamanan.
		</p>
		<ul class="mt-3 space-y-2 text-sm">
			{#each data.passkeys as passkey (passkey.id)}
				<li class="border-t border-stone-100 pt-2 dark:border-stone-800">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<span>
							{passkey.name} · {passkey.deviceType}{passkey.backedUp ? ' · tersinkron' : ''}
						</span>
						{#if konfirmasiHapusPasskey !== passkey.id}
							<button
								type="button"
								disabled={sibukAksi !== null}
								onclick={() => (konfirmasiHapusPasskey = passkey.id)}
								class="min-h-11 rounded-full px-3 text-sm text-red-700 underline-offset-4 hover:underline disabled:opacity-50 dark:text-red-300"
							>
								Hapus…
							</button>
						{/if}
					</div>
					{#if konfirmasiHapusPasskey === passkey.id}
						<div class="mt-1 space-y-3 rounded-xl bg-red-50 p-3 dark:bg-red-950/60">
							<p class="text-sm text-red-900 dark:text-red-100">
								Hapus passkey “{passkey.name}”? Perangkat itu tidak bisa lagi masuk dengan passkey
								ini. Tindakan ini tidak bisa dibatalkan.
							</p>
							<div class="flex flex-wrap gap-2">
								<button
									type="button"
									disabled={sibukAksi !== null}
									onclick={() => hapusPasskey(passkey.id)}
									class={bahayaClass}
								>
									{sibukAksi === 'hapus-passkey' ? 'Menghapus…' : 'Ya, hapus passkey'}
								</button>
								<button
									type="button"
									disabled={sibukAksi !== null}
									onclick={() => (konfirmasiHapusPasskey = null)}
									class={batalClass}
								>
									Batal
								</button>
							</div>
						</div>
					{/if}
				</li>
			{:else}
				<li class="text-stone-500 dark:text-stone-400">Belum ada passkey.</li>
			{/each}
		</ul>
		<div class="mt-3 space-y-3">
			<label class="block">
				<span class={labelClass}>Nama perangkat (opsional)</span>
				<input bind:value={namaPasskey} placeholder="mis. HP utama" class={inputClass}>
			</label>
			<button
				type="button"
				disabled={sibukAksi !== null}
				onclick={tambahPasskey}
				class={buttonClass}
			>
				{sibukAksi === 'tambah-passkey' ? 'Menambah passkey…' : 'Tambah passkey'}
			</button>
		</div>
	</section>

	<section class={sectionClass}>
		<h2 class="font-semibold">TOTP {data.twoFactorEnabled ? '(aktif)' : '(belum aktif)'}</h2>
		<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
			Kode sekali pakai dari aplikasi autentikator. Aksi TOTP butuh kata sandi Anda.
		</p>
		<div class="mt-3 space-y-3">
			<label class="block">
				<span class={labelClass}>Kata sandi (untuk aksi TOTP)</span>
				<input
					bind:value={kataSandi}
					type="password"
					autocomplete="current-password"
					class={inputClass}
				>
			</label>
			{#if !data.twoFactorEnabled && !totpUri}
				<button
					type="button"
					disabled={sibukAksi !== null || !kataSandi}
					onclick={mulaiTotp}
					class={buttonClass}
				>
					{sibukAksi === 'mulai-totp' ? 'Menyiapkan TOTP…' : 'Mulai aktifkan TOTP'}
				</button>
			{/if}
			{#if totpUri}
				<div class="rounded-xl bg-white p-3 dark:bg-stone-100">
					<!-- QR dibuat lokal dari URI TOTP oleh uqr; tidak ada data yang dikirim keluar. -->
					{@html renderSVG(totpUri, { border: 2 })}
				</div>
				<p class="break-all text-sm">Secret manual: <code id="secret-totp">{secretTotp}</code></p>
				<CopyButton text={secretTotp} label="Salin secret TOTP" targetId="secret-totp" />
				<label class="block">
					<span class={labelClass}>Kode 6 digit dari autentikator</span>
					<input
						bind:value={kodeTotp}
						inputmode="numeric"
						autocomplete="one-time-code"
						class={inputClass}
					>
				</label>
				<button
					type="button"
					disabled={sibukAksi !== null || !kodeTotp}
					onclick={verifikasiTotp}
					class={buttonClass}
				>
					{sibukAksi === 'verifikasi-totp' ? 'Memverifikasi…' : 'Verifikasi dan aktifkan'}
				</button>
			{/if}
			{#if backupCodes.length > 0}
				<div
					class="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
				>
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
					<div class="space-y-3 rounded-xl bg-amber-50 p-3 dark:bg-amber-950/60">
						<p class="text-sm text-amber-900 dark:text-amber-100">
							Buat backup code baru? Backup code lama langsung tidak berlaku. Kode baru hanya tampil
							sekali.
						</p>
						<div class="flex flex-wrap gap-2">
							<button
								type="button"
								disabled={sibukAksi !== null || !kataSandi}
								onclick={buatBackupCodes}
								class={buttonClass}
							>
								{sibukAksi === 'backup-codes' ? 'Membuat kode…' : 'Ya, buat kode baru'}
							</button>
							<button
								type="button"
								disabled={sibukAksi !== null}
								onclick={() => (konfirmasiBackupCodes = false)}
								class={batalClass}
							>
								Batal
							</button>
						</div>
					</div>
				{:else if konfirmasiMatikanTotp}
					<div class="space-y-3 rounded-xl bg-red-50 p-3 dark:bg-red-950/60">
						<p class="text-sm text-red-900 dark:text-red-100">
							Matikan TOTP? Login berikutnya tidak lagi meminta kode autentikator, jadi akun hanya
							dilindungi kata sandi (dan passkey bila ada).
						</p>
						<div class="flex flex-wrap gap-2">
							<button
								type="button"
								disabled={sibukAksi !== null || !kataSandi}
								onclick={matikanTotp}
								class={bahayaClass}
							>
								{sibukAksi === 'matikan-totp' ? 'Mematikan TOTP…' : 'Ya, matikan TOTP'}
							</button>
							<button
								type="button"
								disabled={sibukAksi !== null}
								onclick={() => (konfirmasiMatikanTotp = false)}
								class={batalClass}
							>
								Batal
							</button>
						</div>
					</div>
				{:else}
					<div class="flex flex-wrap gap-2">
						<button
							type="button"
							disabled={sibukAksi !== null || !kataSandi}
							onclick={() => (konfirmasiBackupCodes = true)}
							class={buttonClass}
						>
							Buat backup code baru…
						</button>
						<button
							type="button"
							disabled={sibukAksi !== null || !kataSandi}
							onclick={() => (konfirmasiMatikanTotp = true)}
							class="min-h-11 rounded-xl px-4 font-semibold text-red-700 ring-1 ring-red-300 disabled:opacity-50 dark:text-red-300 dark:ring-red-800"
						>
							Matikan TOTP…
						</button>
					</div>
				{/if}
			{/if}
		</div>
	</section>

	<section class={sectionClass}>
		<h2 class="font-semibold">Notifikasi push</h2>
		<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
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
				<button
					type="button"
					disabled={sibukAksi !== null}
					onclick={matikanPush}
					class={buttonClass}
				>
					{sibukAksi === 'matikan-push' ? 'Mematikan push…' : 'Matikan push di perangkat ini'}
				</button>
			{:else}
				<button
					type="button"
					disabled={sibukAksi !== null || !data.vapidPublicKey}
					onclick={aktifkanPush}
					class={buttonClass}
				>
					{sibukAksi === 'aktifkan-push' ? 'Mengaktifkan push…' : 'Aktifkan push'}
				</button>
			{/if}
		</div>
	</section>
</div>
