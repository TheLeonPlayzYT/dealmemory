# App Router (`app`)

## Overview
Defines the Next.js App Router shell, root layout metadata, client-side DealMemory 3-pane dashboard page, and the HTTP API route subtree under `./api/README.md`.

## Interface
- `[layout.tsx:metadata]` — Exported Next.js `Metadata` object.
- `[layout.tsx:RootLayout]` — Default-exported React Server Component wrapping `children` in `<html lang="en" className="dark">`.
- `[page.tsx:DealMemoryDashboardPage]` — Default-exported `'use client'` dashboard wiring `TopBar`, `AccountModal`, diagnostic/error-retry/toast banners, `DealTimelinePane`, `CopilotPane`, and `RecallInspectorPane`.
- `api` — [./api/README.md](./api/README.md) — HTTP API route handlers (`/api/accounts`, `/api/accounts/[id]`, `/api/accounts/[id]/objections/[objectionId]`, `/api/calls`, `/api/calls/extract`, `/api/copilot`, `/api/health`, `/api/seed`, `/api/sync`).

## Invariants
- `[page.tsx:DealMemoryDashboardPage]` — Preserves `singleResult` and `compareResults` with `isCopilotStale = true` when a call is logged or an objection status changes, clearing results only on account/stage switch or regeneration.
- `[page.tsx:handleResetAndSeed]` — Sends `POST /api/seed` with `{ stage: 20, scope: 'examples' }` so user deals and promoted playbook patterns remain untouched.
- `[page.tsx:callCopilotApi]` — Sends `stageCallLimit` only for `origin === 'example'` deals and `includePlaybook` for `origin === 'user'` deals.

## Side Effects
- Fetches `/api/health`, `/api/accounts` (`?includeArchived=true`), `/api/accounts/[id]` (`PATCH`), `/api/seed` (`POST`), `/api/sync` (`POST`), and `/api/copilot` (`POST`).

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
