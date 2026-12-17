# Accounts API (`/api/accounts`)

## Overview
Exposes Next.js App Router `GET` and `POST` endpoints to list active (or archived) deal accounts alongside cross-deal playbook patterns, and to create new custom `origin: 'user'` deal accounts persisted to `dealmemory.json`.

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:GET]` — Returns `{ accounts, archivedCount, patterns, totalCalls }`. Supports `?includeArchived=true`.
- `[route.ts:POST]` — Accepts `{ name, industry, dealValueArr?, targetCloseQuarter?, summary? }`, validates non-empty `name` and `industry` (`400`), generates a collision-checked URL/bank-safe slug, persists via `createUserAccount` (`@/lib/store`), and returns `201 { account }`.
- `id`: [./[id]/README.md](./[id]/README.md) — `PATCH /api/accounts/[id]` (soft archiving) and `objections/[objectionId]` ([./[id]/objections/[objectionId]/README.md](./[id]/objections/[objectionId]/README.md)).

## Invariants
- `[route.ts:GET]` — Excludes `archived: true` accounts unless `?includeArchived=true` is passed; `totalCalls` sums `calls.length` across returned `accounts`.
- `[route.ts:POST]` — Always sets `origin: 'user'`, `archived: false`, and avoids collisions with `SEEDED_ACCOUNT_IDS`.

## Side Effects
- `[route.ts:POST]` — Mutates and persists `dealmemory.json` via `createUserAccount`.

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
