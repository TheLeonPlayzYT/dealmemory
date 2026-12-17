# Health API (`/api/health`)

## Overview
Exposes a Next.js App Router `GET` endpoint reporting live/fallback runtime telemetry and errors for Hindsight and Groq, plus local disk persistence diagnostics (`dataDir`, `schemaVersion`, example/custom/archived counts, `pendingSyncCount`, `lastWriteError`, and `corruptRecoveryWarning`).

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:GET]` — Returns `{ status: 'ok', hindsight, groq, store, storage }`.

## Invariants
- `[route.ts:GET]` — Reports actual runtime `mode` and `lastError` from `getHindsightTelemetry()` (`@/lib/hindsight`) and `getGroqTelemetry()` (`@/lib/groq`), plus `getStorageDiagnostics()` (`@/lib/store`).

## Side Effects
- None (reads local store diagnostics if not yet hydrated).

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
