# Call Transcript Extraction API (`/api/calls/extract`)

## Overview
Exposes a Next.js App Router `POST` endpoint that converts raw meeting notes or transcripts (up to 35,000 characters) into an editable `ExtractedCallDraft` via Groq (`lib/groq.ts`) with a deterministic local heuristic extractor fallback.

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:POST]` — Accepts `{ accountId, rawText }` and returns `{ draft, extractionMode, modelUsed, latencyMs, requestId, warnings }` (`200`), `400` on malformed slug or empty/`> 35000`-char `rawText`, or `404` if account is missing.

## Invariants
- `[route.ts:POST]` — Strictly enforces `1 <= rawText.trim().length` and `rawText.length <= 35000`; does not mutate `dealmemory.json` or Hindsight banks (read-only preview gate).

## Side Effects
- `[route.ts:POST]` — Invokes `extractCallFromRawText` (`@/lib/groq`), which calls Groq Chat Completions when configured.

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
