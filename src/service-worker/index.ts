/// <reference types="@sveltejs/kit" />
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';

const CACHE = `pantau-akun-muse-${version}`;
const ASSETS = [...immutable, ...assets];

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(ASSETS))
			.then(() => (self as unknown as ServiceWorkerGlobalScope).skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
			)
			.then(() => (self as unknown as ServiceWorkerGlobalScope).clients.claim())
	);
});

self.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	// Hanya aset statis yang di-cache. Data kuota privat tidak pernah di-cache:
	// data basi lebih buruk daripada layar kosong.
	if (event.request.method !== 'GET' || !ASSETS.includes(url.pathname)) return;
	event.respondWith(caches.match(event.request).then((cached) => cached ?? fetch(event.request)));
});

interface PushPayload {
	title?: string;
	body?: string;
	url?: string;
	alertId?: string;
}

self.addEventListener('push', (event) => {
	const scope = self as unknown as ServiceWorkerGlobalScope;
	let payload: PushPayload = {};
	try {
		payload = (event.data?.json() ?? {}) as PushPayload;
	} catch {
		payload = { body: event.data?.text() ?? '' };
	}
	const title = payload.title ?? 'Pantau Akun Muse';
	event.waitUntil(
		scope.registration.showNotification(title, {
			body: payload.body ?? 'Ada peringatan kuota.',
			icon: '/icon-192.png',
			badge: '/icon-192.png',
			tag: payload.alertId ?? 'pantau-akun-muse',
			data: { url: payload.url ?? '/' }
		})
	);
});

self.addEventListener('notificationclick', (event) => {
	const scope = self as unknown as ServiceWorkerGlobalScope;
	event.notification.close();
	const target = new URL(
		(event.notification.data as { url?: string } | null)?.url ?? '/',
		scope.location.origin
	).href;
	event.waitUntil(
		scope.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
			for (const client of clients) {
				if (new URL(client.url).origin === scope.location.origin && 'focus' in client) {
					await client.navigate(target).catch(() => undefined);
					return client.focus();
				}
			}
			return scope.clients.openWindow(target);
		})
	);
});
