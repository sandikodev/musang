import { passkeyClient } from '@better-auth/passkey/client';
import { twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/svelte';

/** Klien Better Auth untuk passkey + TOTP; sesi tetap cookie HttpOnly server. */
export const authClient = createAuthClient({
	plugins: [twoFactorClient(), passkeyClient()]
});
