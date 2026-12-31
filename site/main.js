// Musang Online landing — vanilla JS, no build step.
// Progressive enhancement only: the page is fully readable without it.

document.documentElement.classList.add('js');

// Current year in the footer.
const yearEl = document.querySelector('[data-year]');
if (yearEl) {
	yearEl.textContent = String(new Date().getFullYear());
}

// Illustrative reset countdown: time until the end of the current week
// (next Monday 00:00 local time). Real countdowns live on your instance.
const countdownEl = document.querySelector('[data-countdown]');
if (countdownEl) {
	const nextReset = () => {
		const now = new Date();
		const reset = new Date(now);
		reset.setHours(24, 0, 0, 0);
		while (reset.getDay() !== 1) {
			reset.setDate(reset.getDate() + 1);
		}
		return reset;
	};
	const render = () => {
		const diff = Math.max(0, nextReset().getTime() - Date.now());
		const days = Math.floor(diff / 86_400_000);
		const hours = Math.floor((diff % 86_400_000) / 3_600_000);
		const minutes = Math.floor((diff % 3_600_000) / 60_000);
		const seconds = Math.floor((diff % 60_000) / 1_000);
		const pad = (value) => String(value).padStart(2, '0');
		countdownEl.textContent = `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
	};
	render();
	setInterval(render, 1_000);
}

// Animate the illustrative quota bar from empty to its value on load,
// unless the visitor prefers reduced motion.
const quotaFill = document.querySelector('[data-quota-fill]');
if (quotaFill && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
	quotaFill.style.width = '0%';
	requestAnimationFrame(() => {
		requestAnimationFrame(() => {
			quotaFill.style.width = '';
		});
	});
}

// Copy buttons for the quickstart snippets, with an aria-live confirmation.
const copyStatus = document.querySelector('[data-copy-status]');
for (const button of document.querySelectorAll('[data-copy-target]')) {
	button.addEventListener('click', async () => {
		const target = document.getElementById(button.dataset.copyTarget);
		if (!target) {
			return;
		}
		const text = target.textContent.trim();
		try {
			await navigator.clipboard.writeText(text);
			button.textContent = 'Copied ✓';
			if (copyStatus) {
				copyStatus.textContent = 'Snippet copied to your clipboard.';
			}
		} catch {
			if (copyStatus) {
				copyStatus.textContent = 'Copy failed — select the snippet and copy it manually.';
			}
		}
		setTimeout(() => {
			button.textContent = 'Copy';
		}, 2_000);
	});
}

// Reveal cards as they scroll into view.
const revealEls = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (entry.isIntersecting) {
					entry.target.classList.add('in');
					observer.unobserve(entry.target);
				}
			}
		},
		{ threshold: 0.12 }
	);
	for (const el of revealEls) {
		observer.observe(el);
	}
} else {
	for (const el of revealEls) {
		el.classList.add('in');
	}
}
