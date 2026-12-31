/**
 * Kebijakan header keamanan + jalur publik, dipisah dari hooks.server.ts
 * agar bisa diuji unit tanpa runtime SvelteKit.
 *
 * CSP sengaja longgar seperlunya tapi nyata: SvelteKit menyisipkan script
 * inline bootstrap dan style inline, QR TOTP adalah SVG inline {@html},
 * maskot/logo adalah aset 'self' (data: untuk ikon kecil). Tidak ada
 * origin eksternal yang dibutuhkan aplikasi privat ini.
 */
export const CONTENT_SECURITY_POLICY = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data:",
	"font-src 'self' data:",
	"connect-src 'self'",
	"worker-src 'self'",
	"manifest-src 'self'",
	"frame-ancestors 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	"object-src 'none'"
].join('; ');

/** Jalur yang boleh diakses tanpa sesi. */
const PUBLIC_PREFIXES = [
	'/login',
	'/setup',
	'/undangan',
	'/api/auth',
	'/api/checkin',
	'/api/v1',
	'/healthz',
	'/readyz',
	'/robots.txt'
];

/**
 * Jalur yang tidak butuh lookup sesi sama sekali: health check harus tetap
 * menjawab walau tabel sesi bermasalah, check-in memakai token pairing,
 * robots.txt statis.
 */
const SKIP_SESSION_PREFIXES = ['/healthz', '/readyz', '/api/checkin', '/api/v1', '/robots.txt'];

function matchesPrefix(path: string, prefixes: string[]): boolean {
	return prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function isPublicPath(path: string): boolean {
	return matchesPrefix(path, PUBLIC_PREFIXES);
}

export function shouldSkipSessionLookup(path: string): boolean {
	return matchesPrefix(path, SKIP_SESSION_PREFIXES);
}

/** Header keamanan untuk setiap respons aplikasi privat ini. */
export function applySecurityHeaders(headers: Headers): void {
	headers.set('content-security-policy', CONTENT_SECURITY_POLICY);
	headers.set('x-frame-options', 'DENY');
	headers.set('x-content-type-options', 'nosniff');
	headers.set('referrer-policy', 'same-origin');
	headers.set('x-robots-tag', 'noindex, nofollow');
}

/**
 * Respons redirect dengan header keamanan. Redirect yang dilempar dari
 * hooks sebelum resolve tidak melewati applySecurityHeaders, jadi hooks
 * mengembalikan respons ini langsung alih-alih melempar redirect().
 */
export function securityRedirectResponse(location: string, status = 303): Response {
	const headers = new Headers({ location });
	applySecurityHeaders(headers);
	return new Response(null, { status, headers });
}
