# Objection Lifecycle API (`/api/accounts/[id]/objections/[objectionId]`)

## Overview
Exposes a Next.js App Router `PATCH` endpoint supporting bidirectional objection status transitions (`open <-> mitigated <-> closed`) persisted on disk and retained as compact `[OBJECTION_STATUS]` events into `deal-<id>`.

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:PATCH]` — Accepts `{ status: 'open' | 'mitigated' | 'closed', resolutionTactic?, callNumber? }` and returns `{ objection, account, syncStatus, warnings }` (`200`), `400` on invalid slug/status, or `404` on missing account/objection.

## Invariants
- `[route.ts:PATCH]` — Moving to `closed` sets `closedInCallNumber`; moving away from `closed` (`open` or `mitigated`) clears `closedInCallNumber` and appends a `statusHistory` transition entry.
- `[route.ts:PATCH]` — Sets `syncStatus` to `'synced_live'` on live retain success, `'pending_live'` on configured upstream failure, or `'fallback_only'` when Hindsight is unconfigured.

## Side Effects
- `[route.ts:PATCH]` — Mutates `dealmemory.json` via `updateObjectionStatus` and `updateObjectionSyncResult` (`@/lib/store`), and sends `[OBJECTION_STATUS]` to Hindsight via `retainObjectionStatus` (`@/lib/hindsight`).

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
