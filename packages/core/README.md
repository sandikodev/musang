# @musang/core

Pure domain core of Musang Online (ADR 0008): quota rules, pairing HMAC,
persona/presence contracts, and mailbox handoff lifecycle. No SvelteKit,
Better Auth, Drizzle, `bun:sqlite`, or `apps/server` imports — surfaces
(GUI, CLI, MCP, bridge, gateway) consume this package, never the reverse.

```ts
import { quotaState, sortByReadiness } from '@musang/core/quota';
import { transitionHandoff } from '@musang/core/mailbox';
```

Tests live next to the code and run with `bun test` from the repo root.
