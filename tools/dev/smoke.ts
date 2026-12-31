// Smoke test server hasil build: bun run server:smoke [baseUrl]
// Opsional: SMOKE_EMAIL + SMOKE_PASSWORD untuk memeriksa halaman admin/keamanan.
const base = process.argv[2] ?? 'http://127.0.0.1:3000';
const health = await fetch(`${base}/healthz`);
console.log('healthz', health.status, await health.text());
const ready = await fetch(`${base}/readyz`);
console.log('readyz', ready.status, await ready.text());
for (const path of ['/', '/admin', '/keamanan']) {
	const response = await fetch(`${base}${path}`, { redirect: 'manual' });
	console.log(`GET ${path} tanpa login`, response.status, response.headers.get('location') ?? '');
	if (response.status !== 303) process.exit(1);
}
if (!health.ok || !ready.ok) process.exit(1);

const email = process.env.SMOKE_EMAIL;
const password = process.env.SMOKE_PASSWORD;
if (email && password) {
	const login = await fetch(`${base}/api/auth/sign-in/email`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: base },
		body: JSON.stringify({ email, password })
	});
	if (!login.ok) {
		console.error('Login smoke gagal', login.status);
		process.exit(1);
	}
	const cookie = login.headers
		.getSetCookie()
		.map((line) => line.split(';')[0])
		.join('; ');
	for (const path of ['/', '/admin', '/keamanan']) {
		const response = await fetch(`${base}${path}`, { headers: { cookie } });
		console.log(`GET ${path} sebagai admin`, response.status);
		if (!response.ok) process.exit(1);
	}
}
console.log('Smoke lulus: dashboard tertutup untuk tamu.');
