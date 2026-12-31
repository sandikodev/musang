<script lang="ts">
/**
 * Tombol salin untuk secret tampil-sekali. Memakai Clipboard API;
 * bila gagal (izin/konteks tidak aman), jujur mengaku gagal dan memilih
 * teks target (bila targetId diberikan) supaya bisa disalin manual.
 */
let {
	text,
	label = 'Salin',
	targetId
}: { text: string; label?: string; targetId?: string } = $props();

let status = $state<'idle' | 'tersalin' | 'gagal'>('idle');

async function salin() {
	try {
		if (!navigator.clipboard?.writeText) throw new Error('clipboard tidak tersedia');
		await navigator.clipboard.writeText(text);
		status = 'tersalin';
	} catch {
		status = 'gagal';
		if (targetId) {
			const el = document.getElementById(targetId);
			if (el) {
				const range = document.createRange();
				range.selectNodeContents(el);
				const selection = window.getSelection();
				selection?.removeAllRanges();
				selection?.addRange(range);
			}
		}
	}
}
</script>

<span class="inline-flex flex-wrap items-center gap-2">
	<button
		type="button"
		onclick={salin}
		class="min-h-11 rounded-full px-3 text-sm font-semibold text-teal-800 underline-offset-4 ring-1 ring-teal-700/40 hover:underline dark:text-teal-200 dark:ring-teal-300/40"
	>
		{label}
	</button>
	{#if status === 'tersalin'}
		<span role="status" class="text-sm font-medium">Tersalin.</span>
	{:else if status === 'gagal'}
		<span role="alert" class="text-sm font-medium">
			Gagal menyalin otomatis{targetId ? ' — teks dipilih, salin manual' : ' — salin manual'}.
		</span>
	{/if}
</span>
