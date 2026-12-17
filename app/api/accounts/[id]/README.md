# Account Archive API (`/api/accounts/[id]`)

## Overview
Exposes a Next.js App Router `PATCH` endpoint for soft archiving (`archived: boolean`) on user-created deal accounts.

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:PATCH]` — Accepts `{ archived: boolean }` and returns `{ account }` (`200`), `400` on malformed slug/payload, `403` on `origin: 'example'` accounts, or `404` if not found.
- `objections/[objectionId]`: [./objections/[objectionId]/README.md](./objections/[objectionId]/README.md) — `PATCH` objection lifecycle transitions.

## Invariants
- `[route.ts:PATCH]` — Validates `[id]` against `isValidAccountSlug` (`400`) and rejects archiving example accounts (`finledger`, `paypulse`, `healthgrid`) with HTTP `403`.

## Side Effects
- `[route.ts:PATCH]` — Persists `archived` and `updatedAt` in `dealmemory.json` via `setAccountArchived` (`@/lib/store`).

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
