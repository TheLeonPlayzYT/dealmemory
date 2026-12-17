# Calls API (`/api/calls`)

## Overview
Exposes a Next.js App Router `POST` endpoint that validates and records new call notes (with optional `rawTranscript`, `clientRequestId` idempotency, stakeholder auto-upsert, and existing objection resolution) into `dealmemory.json`, retains compact digests to `deal-<id>`, and optionally promotes hardened-anonymized tactics to `playbook-global`.

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:POST]` — Returns `201 { call, account, hindsightMode, syncStatus, redactionSummary, requestId, warnings }` (or `200` on `clientRequestId` deduplication), `400` on validation errors/malformed slug, or `404` on missing account/objection.
- `extract`: [./extract/README.md](./extract/README.md) — `POST /api/calls/extract` bounded raw transcript extraction.

## Invariants
- `[route.ts:POST]` — Validates `accountId` via `isValidAccountSlug` (`400`) and looks up account via `getAccount` (`404`).
- `[route.ts:POST]` — Never retains `rawTranscript` to Hindsight; uses immutable `${bankId}-call-${call.id}` document IDs.
- `[route.ts:POST]` — Playbook promotion requires non-empty `call.tacticUsed` (never falling back to unredacted `call.summary`) and scrubs PII via `anonymizeForPlaybook` (`@/lib/anonymize`).

## Side Effects
- `[route.ts:POST]` — Persists call, stakeholder, objection updates, and promoted pattern in `dealmemory.json` (`@/lib/store`), and calls `retainCallNote`, `retainObjectionStatus`, and `retainPlaybookPattern` (`@/lib/hindsight`).

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
