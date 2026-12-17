# DealMemory Local-First Working Prototype

* **Author:** TheLeonPlayzYT
* **Date:** 2026-12-17

## Overview

DealMemory is currently a 3-account demonstration app (`finledger`, `paypulse`, `healthgrid`) stored in process memory (`globalThis.__dealMemoryStore`), where server restarts erase changes and clicking reset wipes all accounts and `playbook-global`. This brief scopes turning DealMemory into a local-first working prototype for a single sales rep or small team: users can create custom deal accounts, paste raw call notes or transcripts for structured extraction and review, and track objection resolution (`open -> mitigated -> closed`) on disk alongside the three seeded example accounts.

## Analysis

Across all seven Goldfish review lenses, the current codebase conflicts with real usage in four main ways and leads to four targeted design resolutions:

1. **Dual-Store State vs. Scoped Resets (`lib/store.ts`, `lib/hindsight.ts`, `app/api/seed/route.ts`)**
   * *Contradiction:* Keeping operational state in `globalThis.__dealMemoryStore` and fallback memory in `globalThis.__dealMemoryHindsightFallback` causes split-brain loss on restart, while `POST /api/seed` currently calls `resetStore()` and deletes `playbook-global`, destroying user deals and user-promoted tactics. Concurrent writes can also collide on mutable `callNumber` document IDs or fail with Windows file-locking errors (`EPERM`/`EBUSY`).
   * *Resolution (Segmentation + Atomic Outbox):* Store all operational state in one atomic JSON file (`dealmemory.json` under `DEALMEMORY_DATA_DIR`, defaulting to `.data/`) guarded by an in-process async write queue, temp-file write + retry-rename, and a `schemaVersion: 1` envelope. Query fallback recall directly from that single store instead of persisting a second fallback database. Tag records with `origin: 'example' | 'user'` and per-item sync state (`synced_live` | `pending_live` | `fallback_only`) using immutable `call.id` document IDs so example resets only touch `origin: 'example'` accounts and upsert seed patterns by ID without deleting `playbook-global`.

2. **Closed 3-Account Assumptions & Demo Stage Presets (`types/deal.ts`, `app/api/*`, `components/*`)**
   * *Contradiction:* `AccountId` is locked to `'finledger' | 'paypulse' | 'healthgrid'`, duplicated in `VALID_ACCOUNT_IDS` sets, hardcoded in `QUICK_PROMPTS_BY_ACCOUNT` (falling back to FinLedger prompts), and coupled to `TopBar` stage presets (`1 | 5 | 20`). On a real custom deal, `stageCallLimit` locks logged calls as `"Future (locked)"` and hides `playbook-global` until call 20.
   * *Resolution:* Widen `AccountId` to `string`, validate dynamically via `getAccount(id)`, group the left-pane switcher into **Example Deals** vs. **Your Deals**, rename reset to **Reset Example Deals**, and scope `1 | 5 | 20` time-travel presets to example accounts while defaulting custom accounts to **All Logged Calls** with an explicit **Include Playbook** toggle.

3. **Transcript Ingestion Friction vs. Token Limits, Fallbacks, & Playbook Hygiene (`lib/groq.ts`, `app/api/calls/route.ts`)**
   * *Contradiction:* Pasting raw 8k–20k token transcripts straight into Groq risks TPM limits and 20s timeouts, auto-committing unreviewed fields (with `promoteToPlaybook` defaulting `true`) risks storing hallucinated objections, and retaining raw transcripts verbatim into Hindsight dilutes recall scoring. In addition, `anonymizeForPlaybook` lacks word boundaries on `account.name`, misses emails/domains/phones/unlisted attendees and `dr` titles, and falls back to unredacted `call.summary`.
   * *Resolution (Two-Step Extraction + Cold/Hot Split):* Add a bounded `POST /api/calls/extract` endpoint using `lib/groq.ts` (plus a deterministic local heuristic fallback when Groq is offline) that pre-fills the call form for user review before `POST /api/calls` commits. Default `promoteToPlaybook` to `false` unless confirmed, archive raw transcript text locally on disk while retaining only the compact structured digest into `deal-<id>`, and harden `anonymizeForPlaybook` inside `lib/` with boundary-safe name scrubbing, PII regexes, and redaction counts.

4. **Mutable Objection Lifecycle vs. Append-Only Hindsight Facts & Telemetry Gaps (`types/deal.ts`, `lib/store.ts`, `app/api/health/route.ts`)**
   * *Contradiction:* `addCallNote` always appends `status: 'open'` objections without updating existing ones, `buildMemoryGroundedPrompt` omits `account.objections` status, `call.retainedToHindsight` reports `true` even on fallback, `/api/health` infers live status from `lastSeedMode`, and `/api/copilot` reports `hindsightMode: 'live'` when memory is off.
   * *Resolution:* Add explicit objection status updates (`open -> mitigated -> closed`) via a `PATCH` route and optional `resolvesObjectionId` on `POST /api/calls`, auto-upsert `account.stakeholders` inside `addCallNote`, retain concise `[OBJECTION_STATUS]` events into `deal-<id>`, pass active objection states into Copilot prompts, and report honest `synced_live` / `pending_live` / `fallback_only` / `bypassed` telemetry plus UI warning banners.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * Persist custom and example deals, calls, stakeholders, objections, and playbook patterns in one atomic local JSON store (`DEALMEMORY_DATA_DIR`).
  * Support creating custom deal accounts (`AccountId = string`) visually separated from the 3 seeded example accounts, with scoped example resets that preserve user deals and user-promoted playbook patterns.
  * Add two-step raw call-note/transcript extraction (`POST /api/calls/extract` -> review/edit -> `POST /api/calls`) with Groq + deterministic fallback and cold local transcript storage.
  * Support explicit `open -> mitigated -> closed` objection transitions synchronized with `deal-<id>` and Copilot prompts.
  * Harden `anonymizeForPlaybook` and expose honest `live | pending_live | fallback | bypassed` telemetry and UI error/warning states.
* **Out-of-Scope Non-Goals:**
  * Multi-user authentication, user accounts, or RBAC.
  * External CRM OAuth integrations, webhooks, or live CRM sync.
  * Using or reviving the empty `backend/` directory.
  * Adding SQLite/ORM/migration tooling or async background file-upload/chunking queues.

## Alternatives Weighed

* **SQLite (`better-sqlite3`) + ORM vs. Single Atomic JSON File:** Rejected SQLite (`better-sqlite3`) to avoid native Windows C++ build dependencies and schema migration overhead for small nested account records, and rejected two separate JSON files to prevent split-brain drift between operational state and fallback memory.
* **Auto-Commit Transcript Ingestion vs. Two-Step Extract & Review:** Rejected auto-saving raw LLM extractions straight into `deal-<id>` and `playbook-global` because fallback heuristic extraction or LLM hallucinations would silently corrupt long-term memory.
* **Full Stakeholder CRUD UI vs. Auto-Upsert on Call Logging:** Rejected dedicated stakeholder creation/edit routes and modals to avoid form bloat; stakeholders are upserted automatically from call logging and extraction review.
* **Deleting `playbook-global` on Reset vs. Scoped Seed Upserts:** Rejected calling `DELETE` on `playbook-global` during demo resets because it erases cross-deal tactics promoted from user accounts.

## Key Decisions & Staging for Next Steps

Before moving to `/egm-draft`, resolve these open decisions:

1. **Pending Hindsight Sync Policy:** When offline calls or patterns are marked `pending_live`, should they reconcile automatically on the next live `/api/calls`, `/api/copilot`, or `/api/seed` request, via an explicit UI sync button, or both?
2. **Custom Account Deletion & Error Status Contract:** Should v1 include deleting user-created accounts (`DELETE /api/accounts/[id]`), and should unknown `accountId` return `404` (updating `tests/api-e2e.mjs` to match and running tests against an isolated temp `DEALMEMORY_DATA_DIR`)?
3. **Zero-Call Custom Account Behavior:** When a newly created account has 0 logged calls, should Copilot generate a cold-start brief from account metadata + optional `playbook-global`, or require at least 1 logged call?
4. **Transcript Size Cap & Objection Transitions:** Confirm a max raw transcript size (e.g., 30k–40k chars), whether `closed` objections can be reopened (`open <-> mitigated -> closed`), and whether Copilot should de-emphasize `closed` objections by default.
