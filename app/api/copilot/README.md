# Copilot API (`/api/copilot`)

## Overview
Exposes a Next.js App Router `POST` endpoint generating Call Briefs or Follow-Up Emails via Groq (`lib/groq.ts`), supporting 0-call cold starts, bounded 4s pre-recall outbox flushing, stage replay scoping on example deals vs. full-history + `includePlaybook` toggling on user deals, and authoritative active/settled objection grounding.

## Interface
- `[route.ts:dynamic]` — `'force-dynamic'`
- `[route.ts:POST]` — Accepts `CopilotRequest` (`{ accountId, taskType, memoryEnabled, prompt?, stageCallLimit?, includePlaybook? }`) and returns `CopilotResponse` (`200`), `400` on malformed slug/payload, or `404` when missing.

## Invariants
- `[route.ts:POST]` — When `memoryEnabled` is `false`, sets `telemetry.hindsightMode = 'bypassed'`, `recalledAccountFacts = []`, `crossDealPatterns = []`, and `reflectionSummary = null`.
- `[route.ts:POST]` — Stage replay (`stageCallLimit`) applies only when `account.origin === 'example'`; `0`-call accounts skip empty `deal-<id>` recall/reflect and optionally query `playbook-global` based on `includePlaybook`.
- `[route.ts:POST]` — When `memoryEnabled` is `true` and Hindsight is configured with pending items on the active account, runs bounded `syncPendingItems({ accountId, timeoutMs: 4000 })` before `recall`.

## Side Effects
- `[route.ts:POST]` — May flush pending sync items (`lib/hindsight.ts` + `lib/store.ts`), queries Hindsight `recall`/`reflect`, and calls Groq (`lib/groq.ts`).

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
