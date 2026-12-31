<script lang="ts">
import mascotUrl from '@musang/brand/assets/mascot.svg';
import LinkButton from '#lib/ui/LinkButton.svelte';
import { page } from '$app/state';
</script>

<div class="mx-auto max-w-md py-10 text-center">
	<img src={mascotUrl} alt="" width="120" height="120" class="mx-auto size-28">
	<h1 class="mt-4 text-2xl font-extrabold tracking-tight">
		{page.status === 404 ? 'Musangnya nyasar' : 'Ada yang tersandung'}
	</h1>
	<p class="mt-2 text-sm text-fg-muted tabular-nums">
		{page.status === 404
			? 'Halaman ini tidak ditemukan di instance Musang kamu.'
			: `Server menjawab ${page.status}. Coba lagi sebentar lagi; data kuotamu tidak berubah karena ini.`}
	</p>
	{#if page.error?.message && page.status !== 404}
		<p class="mt-2 text-sm text-fg-muted">{page.error.message}</p>
	{/if}
	<div class="mt-5 flex flex-wrap justify-center gap-2">
		<LinkButton href="/">Kembali ke akun</LinkButton>
		<LinkButton href="/login" variant="secondary">Ke halaman masuk</LinkButton>
	</div>
</div>
