<script lang="ts">
import { untrack } from 'svelte';
import { renderSVG } from 'uqr';
import { authClient } from '#lib/auth-client';
import type { PageData } from './$types';

let { data }: { data: PageData } = $props();

let pesan = $state('');
let galat = $state('');
let sibuk = $state(false);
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
	sibuk = true;
	try {
		const nama = namaPasskey.trim();
		const hasil = await authClient.passkey.addPasskey(nama ? { name: nama } : undefined);
		if (tampilkan(hasil, 'Passkey ditambahkan. Muat ulang halaman untuk melihat daftarnya.')) {
			namaPasskey = '';
		}
	} catch {
		galat = 'Pendaftaran passkey dibatalkan atau tidak didukung perangkat ini.';
	} finally {
		sibuk = false;
	}
}

async function hapusPasskey(id: string) {
	sibuk = true;
	try {
		const hasil = await authClient.passkey.deletePasskey({ id });
		tampilkan(hasil, 'Passkey dihapus. Muat ulang halaman untuk memperbarui daftar.');
	} finally {
		sibuk = false;
	}
}

async function mulaiTotp() {
	sibuk = true;
	try {
		const hasil = await authClient.twoFactor.enable({ password: kataSandi, method: 'totp' });
		if (tampilkan(hasil, 'Pindai QR, simpan backup code, lalu verifikasi kode TOTP.')) {
			totpUri = hasil.data && 'totpURI' in hasil.data ? hasil.data.totpURI : '';
			backupCodes = hasil.data && 'backupCodes' in hasil.data ? hasil.data.backupCodes : [];
		}
	} finally {
		sibuk = false;
	}
}

async function verifikasiTotp() {
	sibuk = true;
	try {
		const hasil = await authClient.twoFactor.verifyTotp({ code: kodeTotp.trim() });
		if (tampilkan(hasil, 'TOTP aktif. Login berikutnya akan meminta kode TOTP.')) {
			totpUri = '';
			backupCodes = [];
			kodeTotp = '';
			kataSandi = '';
		}
	} finally {
		sibuk = false;
	}
}

async function matikanTotp() {
	sibuk = true;
	try {
		const hasil = await authClient.twoFactor.disable({ password: kataSandi });
		if (tampilkan(hasil, 'TOTP dimatikan.')) kataSandi = '';
	} finally {
		sibuk = false;
	}
}

async function buatBackupCodes() {
	sibuk = true;
	try {
		const hasil = await authClient.twoFactor.generateBackupCodes({ password: kataSandi });
		if (tampilkan(hasil, 'Backup code baru dibuat. Simpan sekarang, hanya tampil sekali.')) {
			backupCodes = hasil.data?.backupCodes ?? [];
		}
	} finally {
		sibuk = false;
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
	sibuk = true;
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
		sibuk = false;
	}
}

async function matikanPush() {
	sibuk = true;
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
		sibuk = false;
	}
}

const secretTotp = $derived(totpUri ? (new URL(totpUri).searchParams.get('secret') ?? '') : '');
</script>

<h1 class="mb-1 text-2xl font-bold">Keamanan akun</h1>
<p class="mb-5 text-sm text-stone-500 dark:text-stone-400">{data.email}</p>

{#if galat}
	<p
		class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
	>
		{galat}
	</p>
{/if}
{#if pesan}
	<p
		class="mb-4 rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100"
	>
		{pesan}
	</p>
{/if}

<div class="space-y-4">
	<section class={sectionClass}>
		<h2 class="font-semibold">Passkey</h2>
		<p class="mt-1 text-sm text-stone-500">
			Masuk tanpa kata sandi memakai sidik jari, wajah, atau kunci keamanan.
		</p>
		<ul class="mt-3 space-y-2 text-sm">
			{#each data.passkeys as passkey (passkey.id)}
				<li
					class="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 dark:border-stone-800"
				>
					<span
						>{passkey.name} · {passkey.deviceType}{passkey.backedUp ? ' · tersinkron' : ''}</span
					>
					<button
						type="button"
						disabled={sibuk}
						onclick={() => hapusPasskey(passkey.id)}
						class="min-h-11 rounded-full px-3 text-sm text-red-700 underline-offset-4 hover:underline dark:text-red-300"
					>
						Hapus
					</button>
				</li>
			{:else}
				<li class="text-stone-500">Belum ada passkey.</li>
			{/each}
		</ul>
		<div class="mt-3 space-y-3">
			<input bind:value={namaPasskey} placeholder="Nama perangkat (opsional)" class={inputClass}>
			<button type="button" disabled={sibuk} onclick={tambahPasskey} class={buttonClass}>
				Tambah passkey
			</button>
		</div>
	</section>

	<section class={sectionClass}>
		<h2 class="font-semibold">TOTP {data.twoFactorEnabled ? '(aktif)' : '(belum aktif)'}</h2>
		<p class="mt-1 text-sm text-stone-500">
			Kode sekali pakai dari aplikasi autentikator. Aksi TOTP butuh kata sandi Anda.
		</p>
		<div class="mt-3 space-y-3">
			<input
				bind:value={kataSandi}
				type="password"
				autocomplete="current-password"
				placeholder="Kata sandi"
				class={inputClass}
			>
			{#if !data.twoFactorEnabled && !totpUri}
				<button
					type="button"
					disabled={sibuk || !kataSandi}
					onclick={mulaiTotp}
					class={buttonClass}
				>
					Mulai aktifkan TOTP
				</button>
			{/if}
			{#if totpUri}
				<div class="rounded-xl bg-white p-3 dark:bg-stone-100">
					<!-- QR dibuat lokal dari URI TOTP oleh uqr; tidak ada data yang dikirim keluar. -->
					{@html renderSVG(totpUri, { border: 2 })}
				</div>
				<p class="break-all text-sm">Secret manual: <code>{secretTotp}</code></p>
				<input
					bind:value={kodeTotp}
					inputmode="numeric"
					autocomplete="one-time-code"
					placeholder="Kode 6 digit dari autentikator"
					class={inputClass}
				>
				<button
					type="button"
					disabled={sibuk || !kodeTotp}
					onclick={verifikasiTotp}
					class={buttonClass}
				>
					Verifikasi dan aktifkan
				</button>
			{/if}
			{#if backupCodes.length > 0}
				<div
					class="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
				>
					<p class="font-semibold">Backup code — simpan sekarang, hanya tampil sekali:</p>
					<ul class="mt-2 grid grid-cols-2 gap-1 font-mono">
						{#each backupCodes as code (code)}
							<li>{code}</li>
						{/each}
					</ul>
				</div>
			{/if}
			{#if data.twoFactorEnabled}
				<div class="flex flex-wrap gap-2">
					<button
						type="button"
						disabled={sibuk || !kataSandi}
						onclick={buatBackupCodes}
						class={buttonClass}
					>
						Buat backup code baru
					</button>
					<button
						type="button"
						disabled={sibuk || !kataSandi}
						onclick={matikanTotp}
						class="min-h-11 rounded-xl px-4 font-semibold text-red-700 ring-1 ring-red-300 dark:text-red-300 dark:ring-red-800"
					>
						Matikan TOTP
					</button>
				</div>
			{/if}
		</div>
	</section>

	<section class={sectionClass}>
		<h2 class="font-semibold">Notifikasi push</h2>
		<p class="mt-1 text-sm text-stone-500">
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
				<button type="button" disabled={sibuk} onclick={matikanPush} class={buttonClass}>
					Matikan push di perangkat ini
				</button>
			{:else}
				<button
					type="button"
					disabled={sibuk || !data.vapidPublicKey}
					onclick={aktifkanPush}
					class={buttonClass}
				>
					Aktifkan push
				</button>
			{/if}
		</div>
	</section>
</div>
