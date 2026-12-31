import type { RequestHandler } from './$types';

/** Instance privat: tidak ada yang boleh diindeks mesin pencari. */
export const GET: RequestHandler = () =>
	new Response('User-agent: *\nDisallow: /\n', {
		headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }
	});
