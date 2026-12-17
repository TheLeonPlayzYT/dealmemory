# Seed API (`/api/seed`)

## Overview
Exposes Next.js App Router `GET` and `POST` endpoints to inspect store seed metadata and run scoped resets (`scope: 'examples' | 'all'`, defaulting to `'examples'`) that preserve custom user deals and user-promoted `playbook-global` patterns.

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:GET]` — Returns `{ accountCount, totalCalls, patternCount, lastSeedMode, hindsightSeededAt, exampleAccountCount, customAccountCount }`.
- `[route.ts:POST]` — Accepts `{ stage?: 1 | 5 | 20, scope?: 'examples' | 'all' }` and returns `{ ok, mode, stage, scope, accountsSeeded, callsSeeded, patternsSeeded, exampleAccountCount, customAccountCount, warnings }`.

## Invariants
- `[route.ts:POST]` — Default `scope` is `'examples'`, resetting only `origin: 'example'` accounts (`deal-finledger`, `deal-paypulse`, `deal-healthgrid`) and upserting example patterns without deleting `playbook-global` when `origin: 'user'` patterns exist.

## Side Effects
- `[route.ts:POST]` — Calls `resetExampleData(scope)`, `resetHindsightDemoMemory(bankIds)`, `retain`, `retainPlaybookPattern`, and `markSeeded(mode, stage)`.

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
