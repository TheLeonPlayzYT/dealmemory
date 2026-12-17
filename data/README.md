# Data

## Overview

Provides static TypeScript seed fixtures and isolated cloning factories for the initial `DealAccount` (`origin: 'example'`) and `CrossDealPattern` (`origin: 'example'`) datasets in [`seed.ts`](./seed.ts).

## Interface

- `SEED_ACCOUNTS: DealAccount[]` ([`seed.ts`](./seed.ts)): Static array of 3 seeded `DealAccount` records (`'finledger'`, `'paypulse'`, `'healthgrid'`) tagged with `origin: 'example'`, `archived: false`, `createdAt`, `updatedAt`, and initial `syncStatus: 'fallback_only'`.
- `SEED_PATTERNS: CrossDealPattern[]` ([`seed.ts`](./seed.ts)): Static array of 5 seeded `CrossDealPattern` records tagged with `origin: 'example'`, `sourceAccountOrigin: 'example'`, and `syncStatus: 'fallback_only'`.
- `createInitialAccounts(): DealAccount[]` ([`seed.ts`](./seed.ts)): Returns an isolated deep clone of `SEED_ACCOUNTS` via `structuredClone(SEED_ACCOUNTS)`.
- `createInitialPatterns(): CrossDealPattern[]` ([`seed.ts`](./seed.ts)): Returns an isolated deep clone of `SEED_PATTERNS` via `structuredClone(SEED_PATTERNS)`.

## Invariants

- **Caller Isolation**: `createInitialAccounts()` and `createInitialPatterns()` clone `SEED_ACCOUNTS` and `SEED_PATTERNS` using `structuredClone`, preventing downstream mutations from modifying module-level seed constants.
- **Example Provenance Tagging**: Every seeded account, call, objection, and pattern carries `origin: 'example'` (and `syncStatus: 'fallback_only'`) so scoped resets in `lib/store.ts` distinguish example data from user-created records.

## Side Effects

- None.

## Verification

- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
