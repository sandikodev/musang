// Smoke test server hasil build: bun scripts/smoke.ts [baseUrl]
const base = process.argv[2] ?? 'http://127.0.0.1:3000';
const health = await fetch(`${base}/healthz`);
console.log('healthz', health.status, await health.text());
const ready = await fetch(`${base}/readyz`);
console.log('readyz', ready.status, await ready.text());
const home = await fetch(`${base}/`, { redirect: 'manual' });
console.log('GET / tanpa login', home.status, home.headers.get('location') ?? '');
if (!health.ok || !ready.ok || home.status !== 303) process.exit(1);
console.log('Smoke lulus: dashboard tertutup untuk tamu.');
