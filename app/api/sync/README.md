# Sync API (`/api/sync`)

## Overview
Exposes a Next.js App Router `POST` endpoint that flushes all `pending_live` calls, objection status transitions, and promoted playbook patterns from `dealmemory.json` to Hindsight Cloud.

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:POST]` — Calls `syncPendingItems()` (`@/lib/hindsight`) and returns `SyncResponse` (`{ ok, syncedCount, remainingPending, hindsightMode, warnings }`).

## Invariants
- `[route.ts:POST]` — Updates item `syncStatus` to `'synced_live'` only after live Hindsight `retain` succeeds; leaves failed items as `'pending_live'` with `lastSyncError`.

## Side Effects
- `[route.ts:POST]` — Sends Hindsight `PUT`/`POST` retain requests and persists updated `syncStatus` fields to `dealmemory.json`.

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
