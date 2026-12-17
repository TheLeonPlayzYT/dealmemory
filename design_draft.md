# DealMemory Local-First Working Prototype

*   **Author:** TheLeonPlayzYT
*   **Status:** Draft
*   **Date:** 2026-12-17

--------------------------------------------------------------------------------

## Overview

DealMemory is a B2B sales memory and deal-coaching application built with Next.js App Router, Hindsight Memory (`deal-<id>` and `playbook-global`), and Groq inference. Today, it runs only as a volatile 3-account demonstration (`finledger`, `paypulse`, `healthgrid`) backed by process memory (`globalThis.__dealMemoryStore`), where server restarts erase logged calls and resetting the demo wipes all accounts and `playbook-global`.

This design turns DealMemory into a local-first working prototype where a sales rep or small team can create and use real custom deal accounts alongside the three seeded example deals, paste raw call notes or transcripts for structured extraction and review, and track objection resolution (`open -> mitigated -> closed`) across calls without losing user work across restarts or example resets.

## The Problem

Four structural constraints in the current codebase prevent DealMemory from functioning as a usable working prototype alongside the example accounts:

1. **Volatile Dual-Memory State & Destructive Resets:** Operational state (`globalThis.__dealMemoryStore` in `lib/store.ts`) and fallback recall state (`globalThis.__dealMemoryHindsightFallback` in `lib/hindsight.ts`) live in separate process-memory singletons that disappear on restart. Calling `POST /api/seed` runs `resetStore()` and deletes `playbook-global`, destroying custom deals and user-promoted cross-deal tactics.
2. **Closed 3-Account & Demo Stage Coupling:** `AccountId` is locked to `'finledger' | 'paypulse' | 'healthgrid'` in `types/deal.ts`, enforced by `VALID_ACCOUNT_IDS` allowlists in `app/api/calls/route.ts` and `app/api/copilot/route.ts`, hardcoded FinLedger quick prompts in `components/CopilotPane.tsx`, and global `1 | 5 | 20` stage presets in `components/TopBar.tsx` that lock real logged calls as `"Future (locked)"` and hide `playbook-global`.
3. **High-Friction Structured Entry & Unhardened Anonymization:** Logging a call currently requires filling 11 structured form fields (`components/DealTimelinePane.tsx`). Pasting raw meeting notes or transcripts requires bounded structured extraction with human review before committing, plus stronger PII scrubbing in `anonymizeForPlaybook` so unlisted speaker names, domains, emails, phone numbers, and unredacted summaries do not leak into `playbook-global`.
4. **Append-Only Objections & Incomplete Telemetry:** `addCallNote` always appends new objections as `'open'` with no transition workflow (`open -> mitigated -> closed`) and no `[OBJECTION_STATUS]` sync to `deal-<id>`. Meanwhile, `call.retainedToHindsight` reports `true` even on fallback, `/api/health` infers live status from `lastSeedMode`, and `/api/copilot` reports `hindsightMode: 'live'` when memory is turned off.

## Goals

*   **Local-First Disk Persistence:** Persist all example and user-created accounts, calls, stakeholders, objections, playbook patterns, and raw transcript archives in a single atomic JSON store (`dealmemory.json` under `DEALMEMORY_DATA_DIR`, defaulting to `.data/`) using an async write mutex, temp-file write + retry-rename, and a `schemaVersion: 1` envelope.
*   **Custom Deals Alongside Examples:** Support creating custom deal accounts (`AccountId = string` with collision-checked URL/bank-safe slugs) visually grouped under **Your Deals** separately from **Example Deals** (`finledger`, `paypulse`, `healthgrid`), with decoupled Copilot stage controls (**All Logged Calls** + **Include Playbook** toggle on custom deals; `1 | 5 | 20` time-travel replay on example deals).
*   **Two-Step Raw Transcript Ingestion:** Add a bounded `POST /api/calls/extract` endpoint powered by `lib/groq.ts` (with a deterministic local heuristic extractor fallback) that pre-fills editable call fields, stakeholder attribution, and candidate objection resolutions before `POST /api/calls` commits, keeping raw transcripts archived locally while retaining compact structured digests to `deal-<id>`.
*   **Interactive Objection Lifecycle:** Support `open -> mitigated -> closed` transitions both inline on objection cards and when logging a call, retaining concise `[OBJECTION_STATUS]` events into `deal-<id>` and passing active objection statuses into Copilot prompts.
*   **Scoped Resets & Playbook Hygiene:** Scope example resets strictly to `origin: 'example'` deals and seed pattern upserts so custom deals, their `deal-<id>` banks, and user-promoted `playbook-global` tactics survive untouched; harden `anonymizeForPlaybook` against unlisted names, short tokens, and PII patterns.
*   **Honest Sync & Runtime Telemetry:** Track per-item sync state (`synced_live` | `pending_live` | `fallback_only`), report `bypassed` when memory is off, and surface `/api/health` errors and `telemetry.warnings` directly in the UI.

## Non-Goals

*   **No Multi-User Auth or RBAC:** Single-workspace local-first prototype; no login, sessions, user accounts, or team permissions.
*   **No External CRM Sync:** No Salesforce/HubSpot OAuth, webhooks, or bidirectional CRM synchronization.
*   **No `backend/` Service Revival:** All runtime logic stays inside the Next.js App Router and `lib/`; the empty `backend/` directory will not be used or populated.
*   **No SQLite/ORM or Async File-Upload Queues:** No native database binaries, ORMs, migrations, audio/PDF upload parsers, or background worker queues.

## Open Questions

None. All four architectural questions from the concepts brief were resolved during drafting and are incorporated into the Technical Plan below (hybrid active-account pre-recall sync + `POST /api/sync`, reversible soft archiving via `archived` flag, cold-start Copilot at `0` calls, and bidirectional `open <-> mitigated <-> closed` objection transitions).

## Critical User Journeys (CUJs)

### CUJ 1: Create a Custom Deal and Ingest a Raw Call Transcript Alongside Examples

*   **Given:** DealMemory is running with the three seeded Example Deals (`FinLedger`, `PayPulse`, `HealthGrid`) loaded, and `DEALMEMORY_DATA_DIR` points to `.data/`.
*   **When:** The user creates a new custom account (`Acme Cloud`, `Fintech`, `$140k ARR`), pastes a raw meeting transcript into the call-ingestion panel, clicks **Extract Fields**, reviews and edits the pre-filled stakeholder, objection, and `promoteToPlaybook` checkbox, and clicks **Save & Retain Call**.
*   **Then:** `Acme Cloud` is persisted to `dealmemory.json` with `origin: 'user'`, `account.stakeholders` auto-upserts the detected speaker, the raw transcript stays archived locally on the call record, the structured call summary is retained to `deal-acme-cloud` (with honest `synced_live` or `pending_live` status), and restarting the Next.js server reloads `Acme Cloud` and its call history intact.

### CUJ 2: Track Objection Resolution (`open -> mitigated -> closed`) and Ground Copilot

*   **Given:** A custom or example account has an open objection raised in Call #1 (`SOC2 Type II timing`).
*   **When:** The user logs Call #2 addressing the objection (or updates the objection card inline to `mitigated` or `closed` with a resolution tactic), then runs **Generate Call Brief** with **Memory ON**.
*   **Then:** The objection card updates on disk, a compact `[OBJECTION_STATUS]` event is retained into `deal-<id>`, and the Copilot brief cites the updated `mitigated`/`closed` status rather than treating the resolved objection as an active blocker.

### CUJ 3: Reset Example Deals Without Losing User Deals or Promoted Patterns

*   **Given:** The user has created `Acme Cloud`, logged 2 calls, and promoted an anonymized winning tactic from `Acme Cloud` to `playbook-global`.
*   **When:** The user clicks **Reset Example Deals** in the Top Bar.
*   **Then:** `FinLedger`, `PayPulse`, and `HealthGrid` (and their `deal-*` Hindsight banks) reset cleanly to their baseline 6-call fixtures and the 5 seeded example patterns are upserted by deterministic ID, while `Acme Cloud`, its `deal-acme-cloud` bank, and its user-promoted `playbook-global` pattern remain intact.

## Technical Plan (Architecture)

### 1. System Architecture & Data Flow

DealMemory keeps all server logic inside Next.js App Router API routes and `lib/`, replacing dual volatile `globalThis` stores with a single disk-backed store (`DEALMEMORY_DATA_DIR/dealmemory.json`) and an idempotent outbox to Hindsight Cloud:

```text
+--------------------------------------------------------------------------------------+
|                       3-Pane Next.js Dashboard (`app/page.tsx`)                      |
|  [TopBar] Example Reset | Sync Pending (N) | Stage Replay (Example) / Playbook Toggle|
+-------------------------+--------------------------------+---------------------------+
| Deal & Timeline Pane    | Deal Copilot Pane              | Recall Inspector Pane     |
| - Example vs Your Deals | - Call Brief / Follow-Up Email | - deal-<id> Account Facts |
| - Create / Archive Deal | - Memory OFF / ON / Compare    | - playbook-global Patterns|
| - Paste Transcript      | - Stale-output banner on call  | - Hindsight Reflect +     |
|   -> Extract -> Review  |   log (keeps last output)      |   Sync & Warning Badges   |
| - Inline Objection      | - Dynamic account quick prompts|                           |
|   open <-> mit <-> clos |                                |                           |
+------------+------------+---------------+----------------+-------------+-------------+
             |                            |                              ^
             v                            v                              |
+--------------------------------------------------------------------------------------+
|                        Next.js API Routes (`app/api/*`)                              |
|  GET/POST /api/accounts       PATCH /api/accounts/[id] (archive)                     |
|  POST     /api/calls/extract  POST  /api/calls (commit + retain + optional promote)  |
|  PATCH    /api/accounts/[id]/objections/[objectionId] (bidirectional status + sync)  |
|  POST     /api/copilot (0-call cold start + bounded pre-recall flush + Groq)         |
|  POST     /api/seed (scoped example reset)   POST /api/sync (bulk pending flush)     |
|  GET      /api/health (storage, pending sync counts, live/fallback/error telemetry)  |
+------------+----------------------------------------+--------------------------------+
             |                                        |
             v                                        v
+----------------------------------------+  +------------------------------------------+
| Single Atomic Local Store (`lib/store`) |  | External Services (`lib/hindsight`, `groq`)|
| - `${DEALMEMORY_DATA_DIR}/dealmemory.json`| - Hindsight `deal-<id>` (compact digests  |
| - Async write mutex + tmp->rename retry |    + `[OBJECTION_STATUS]` events)          |
| - `schemaVersion: 1`, corrupt quarantine|  - Hindsight `playbook-global` (anonymized |
| - `origin: 'example' | 'user'`          |    patterns via hardened PII scrubber)     |
| - Cold raw transcripts + sync outbox    |  - Groq `openai/gpt-oss-120b` -> `qwen3`   |
| - Fallback recall queries directly here |    -> deterministic local fallback         |
+----------------------------------------+  +------------------------------------------+
```

### 2. Data Model & Single-File Persistence (`types/deal.ts`, `lib/store.ts`, `lib/hindsight.ts`)

1. **Widened Domain Schema (`types/deal.ts`):**
   * Change `AccountId` from `'finledger' | 'paypulse' | 'healthgrid'` to `string`, keeping `SEEDED_ACCOUNT_IDS = ['finledger', 'paypulse', 'healthgrid'] as const` for example fixture identification.
   * Add `origin: 'example' | 'user'`, `archived?: boolean`, `createdAt: string`, and `updatedAt: string` to `DealAccount` (and `origin: 'example' | 'user'`, `sourceAccountOrigin?: 'example' | 'user'` to `CrossDealPattern`).
   * Add `syncStatus: 'synced_live' | 'pending_live' | 'fallback_only'`, `lastSyncError?: string`, and optional `rawTranscript?: string` (stored locally on disk only, omitted from Hindsight payloads) to `CallNote` and `CrossDealPattern`. Keep `retainedToHindsight?: boolean` derived cleanly or deprecated in favor of `syncStatus`.
   * Add `mitigatedInCallNumber?: number`, `updatedAt?: string`, and `statusHistory?: ObjectionTransition[]` (`{ fromStatus, toStatus, callNumber?, tacticUsed?, updatedAt }`) to `DealObjection`, plus `syncStatus?: 'synced_live' | 'pending_live' | 'fallback_only'` so status transitions are tracked in the outbox.
   * Add `'bypassed'` to runtime telemetry mode (`CopilotTelemetryMode = MemoryMode | 'bypassed'`) when `memoryEnabled === false`, plus `warnings`, `requestId`, and `pendingSyncCount` fields.
2. **Atomic Disk Persistence (`lib/store.ts`):**
   * Persist a single `schemaVersion: 1` JSON envelope at `path.join(process.env.DEALMEMORY_DATA_DIR || path.join(process.cwd(), '.data'), 'dealmemory.json')`.
   * Serialize all state mutations (`createAccount`, `archiveAccount`, `addCallNote`, `updateObjectionStatus`, `addPattern`, `resetExampleData`, `markSyncResult`) through an in-process async mutex queue (`withStoreLock`) so concurrent requests cannot race on `callNumber` assignment or clobber writes.
   * Write via temp file (`dealmemory.json.tmp-<pid>-<seq>`) followed by retry-on-`EPERM`/`EBUSY` rename so Windows file locks do not corrupt the store. On corrupt JSON parse during load, quarantine the bad file to `dealmemory.json.corrupt.<timestamp>`, initialize clean example fixtures, and surface the recovery warning in `/api/health`.
   * Eliminate `globalThis.__dealMemoryHindsightFallback`: when Hindsight Cloud is unconfigured or unreachable, `lib/hindsight.ts` queries `recall` / `reflect` directly against `getStoreState()` (`accounts` for `deal-<id>` and `patterns` for `playbook-global`), using deterministic token scoring over structured call summaries and `[OBJECTION_STATUS]` entries (ignoring `rawTranscript` to preserve recall signal quality).

### 3. Scoped Resets & Hybrid Outbox Sync (`app/api/seed/route.ts`, `app/api/sync/route.ts`, `lib/hindsight.ts`)

1. **Non-Destructive Example Resets (`POST /api/seed`):**
   * Default `scope` is `'examples'` (preserving all `origin: 'user'` accounts, user calls/objections, and `origin: 'user'` playbook patterns). An optional `{ scope: 'all' }` (for isolated test/reset scripts) resets everything.
   * Resetting `'examples'` replaces only `finledger`, `paypulse`, and `healthgrid` in the local store and calls `resetHindsightDemoMemory` strictly on `['deal-finledger', 'deal-paypulse', 'deal-healthgrid']`—never sending `DELETE` on `playbook-global` when `origin: 'user'` patterns exist (instead, example patterns are upserted by deterministic `documentId`, and any stale `origin: 'example'` extra patterns are pruned locally; if `scope === 'all'` or no `origin: 'user'` patterns exist, `playbook-global` may be deleted and re-seeded cleanly).
   * `markSeeded` updates `lastSeedMode`, `hindsightSeededAt`, and `retainedToHindsight` / `syncStatus` **only** for `origin: 'example'` accounts. `GET /api/seed` and `POST /api/seed` return existing baseline fields (`accountCount`, `totalCalls`, `patternCount`, `accountsSeeded`, `callsSeeded`, `patternsSeeded`) alongside `exampleAccountCount` and `customAccountCount` so existing test contracts remain clear.
2. **Immutable Document IDs & Hybrid Reconciliation:**
   * All newly logged calls use `documentId: ${bankId}-call-${call.id}` (using `crypto.randomUUID()`), while seeded example calls retain deterministic `${bankId}-call-${call.callNumber}` IDs.
   * Whenever `retain()` succeeds live, `syncStatus` transitions to `'synced_live'`; if Hindsight is configured but fails/times out, `syncStatus` is recorded as `'pending_live'` with `lastSyncError` (and `'fallback_only'` when no API key is configured).
   * **Hybrid Sync:** Before `recall()` in `POST /api/copilot`, if the active `deal-<id>` has `'pending_live'` items and Hindsight is configured, DealMemory runs a bounded flush (4s `AbortSignal.timeout`) for that account's pending calls/objection updates first. Separately, `POST /api/sync` (triggered from the Top Bar **Sync Pending (N)** button) flushes all `'pending_live'` items across all accounts and `playbook-global`.

### 4. Custom Accounts, Soft Archiving & Two-Step Transcript Ingestion

1. **Account Creation & Soft Archiving (`app/api/accounts/route.ts`, `app/api/accounts/[id]/route.ts`):**
   * `POST /api/accounts` accepts `{ name, industry, dealValueArr?, targetCloseQuarter?, summary? }`, generates a collision-checked URL/bank-safe slug `id` (`^[a-z0-9][a-z0-9-]{1,48}$`, rejecting collisions with `SEEDED_ACCOUNT_IDS` by appending a short suffix), sets `origin: 'user'`, `archived: false`, and initializes `stakeholders: []`, `objections: []`, `calls: []`.
   * `PATCH /api/accounts/[id]` toggles `archived: boolean` on `origin: 'user'` accounts (`403` on `origin: 'example'`, `404` if not found).
   * `GET /api/accounts` returns active accounts by default (with `?includeArchived=true` support) and `patterns`. Remove hardcoded `VALID_ACCOUNT_IDS` sets from `/api/calls` and `/api/copilot`: malformed ID formats return `400`, while valid-format missing IDs return `404`.
2. **Two-Step Raw Transcript Extraction (`app/api/calls/extract/route.ts` -> `app/api/calls/route.ts`):**
   * `POST /api/calls/extract` accepts `{ accountId, rawText }` (enforcing a 35,000-character max cap, returning `400` if empty or oversized).
   * Reuses `lib/groq.ts` (`callGroqModel` with `GROQ_PRIMARY_MODEL` -> `GROQ_FALLBACK_MODEL`, `<think>` stripping, and markdown fence stripping) with a strict JSON extraction prompt containing the account's existing `stakeholders` and `objections` (`id`, `title`, `status`) so Groq can propose both new fields (`title`, `stakeholderName`, `stakeholderRole`, `summary`, `pricingDiscussed`, `objectionRaised`, `objectionCategory`, `tacticUsed`, `outcome`, `nextStep`) and optional `resolvesObjectionId` / `suggestedObjectionStatus`.
   * When Groq is unconfigured or fails validation, a deterministic local regex/heuristic extractor builds a best-effort draft from speaker prefixes (`Name (Role):`), currency/ARR tokens, and objection category keywords, returning `extractionMode: 'fallback'` and clear review warnings.
   * **UI Review Gate:** Extraction only pre-fills the editable call form (`promoteToPlaybook` defaults to `false` for `fallback` extractions or `open` objections); nothing is committed until the user clicks **Save & Retain Call** (`POST /api/calls`).
   * `POST /api/calls` persists `rawTranscript` locally on `CallNote` (if provided), auto-upserts `{ name, role }` into `account.stakeholders` if not already present (preventing `Stakeholders (0)` on custom deals), retains only the compact structured digest (`formatCallContent`) to `deal-<id>`, and supports optional `resolvesObjectionId` + `resolutionStatus`.
3. **Hardened Playbook Anonymization (`lib/anonymize.ts`):**
   * Extract `anonymizeForPlaybook` out of `app/api/calls/route.ts` into `lib/anonymize.ts`.
   * Scrub `account.name` (both full string and corporate-suffix-stripped core name like `Inc`, `LLC`, `Corp` using `\b` boundaries), `account.id`, all `account.stakeholders` and any speaker labels extracted from transcripts (excluding titles `dr`, `mr`, `ms`, `mrs`, `prof`, `jr`, `sr`, and guarding against corrupting short common words unless matched as full name or speaker prefix), plus emails, URLs/domains, and phone numbers. Also scrub `persona` and avoid falling back to unredacted `call.summary` when `tacticUsed` is empty. Return redaction counts in telemetry.

### 5. Bidirectional Objection Lifecycle & Decoupled Copilot Behavior

1. **Objection Status Route & Sync (`app/api/accounts/[id]/objections/[objectionId]/route.ts`):**
   * `PATCH` accepts `{ status: 'open' | 'mitigated' | 'closed', resolutionTactic?, callNumber? }`, allowing bidirectional transitions (`open <-> mitigated <-> closed`). Moving back from `closed` to `open` or `mitigated` clears `closedInCallNumber`; moving to `closed` sets `closedInCallNumber`.
   * Appends a transition entry to `statusHistory` on disk and retains a compact `[OBJECTION_STATUS]` event (`documentId: ${bankId}-obj-${objectionId}-${seq}`) to `deal-<id>` in Hindsight.
2. **Copilot 0-Call Cold Start, Authoritative Objections, & Decoupled Stage Presets (`app/api/copilot/route.ts`, `lib/groq.ts`, `components/*`):**
   * **Example Deals (`origin === 'example'`):** Retain `Call 1 / Call 5 / Call 20 (Full + Playbook)` time-travel replay presets in `TopBar`, strictly scoping `recalledAccountFacts` and `playbook-global`.
   * **User Deals (`origin === 'user'`):** Ignore `1 | 5` stage presets; execute against all logged calls with an explicit **Include Playbook (`playbook-global`)** toggle (default `true`).
   * **0-Call Custom Deals:** When `account.calls.length === 0`, skip `recall`/`reflect` on empty `deal-<id>` (returning `recalledAccountFacts: []`), query `playbook-global` if **Include Playbook** is enabled, and synthesize a discovery brief/email from account metadata.
   * **Authoritative Objection Grounding:** `buildMemoryGroundedPrompt` receives `account.objections` (filtered by stage on example accounts) separated into **Active (`open` / `mitigated`)** and **Settled (`closed`)** so reopened or closed objections never contradict stale call notes.
   * **UI Ergonomics:** Group left pane into **Your Deals** + **Example Deals** (scalable list/selector instead of a 3-column grid, plus **New Deal** modal and **Archived** toggle), move transcript paste/extract into a modal or focused tab inside the form, replace FinLedger fallback quick prompts with industry/active-objection dynamic chips, keep stale Copilot outputs visible with a **"New call logged — Regenerate"** banner instead of wiping Center/Right panes, and surface `telemetry.warnings` plus `/api/health` / `/api/accounts` error retries in the UI.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: SQLite (`better-sqlite3` / Drizzle) or Dual JSON Files

*   **Pros:** SQLite provides transactional locks and indexed SQL queries; keeping two separate JSON files mirrors the existing split between `lib/store.ts` and `lib/hindsight.ts`.
*   **Cons:** `better-sqlite3` requires native C++ build toolchains on Windows (`node-gyp`) and ORM/migration boilerplate for small nested JSON records; two separate JSON files lock in split-brain drift between operational state and fallback memory after server restarts.
*   **Reason for Rejection:** Rejected by author: a single atomic JSON file (`DEALMEMORY_DATA_DIR/dealmemory.json`) with an async write mutex and temp-to-rename retries removes native build hazards and eliminates split-brain storage while remaining zero-dependency.

### Alternative B: Auto-Commit Raw Transcript Extraction & File Uploads

*   **Pros:** One-click pasting or uploading `.vtt`/`.pdf`/audio files saves a review click for users.
*   **Cons:** Unbounded transcripts exhaust Groq TPM limits and 20s timeouts, fallback heuristic extraction cannot reliably infer stakeholders or objection statuses without supervision, and auto-committing errors (especially with `promoteToPlaybook` enabled) pollutes `deal-<id>` and `playbook-global`.
*   **Reason for Rejection:** Rejected by author: keeping a bounded (`35,000`-char) two-step `POST /api/calls/extract` preview before `POST /api/calls` keeps human confirmation in the loop and avoids async upload/chunking queue complexity.

### Alternative C: Standalone Stakeholder CRUD Routes and Modals

*   **Pros:** Gives users dedicated forms to create, edit, and delete individual stakeholders prior to logging calls.
*   **Cons:** Adds multiple API routes, extra forms in an already dense left pane, and onboarding friction before logging Call #1 on a custom deal.
*   **Reason for Rejection:** Rejected by author: auto-upserting `{ name, role }` into `account.stakeholders` during `addCallNote` grows stakeholder maps from actual calls without UI or API bloat.

### Alternative D: Deleting `playbook-global` During Example Reset

*   **Pros:** Guarantees a clean remote `playbook-global` bank with a single `DELETE` call.
*   **Cons:** Destroys anonymized cross-deal patterns promoted from user-created deals whenever a user resets the example accounts.
*   **Reason for Rejection:** Rejected by author: scoped example resets preserve `origin: 'user'` accounts, `deal-<userId>` banks, and `origin: 'user'` patterns while upserting the 5 seeded example patterns by deterministic `documentId`.

### Alternative E: Explicit-Only Sync or Unbounded Automatic Sync

*   **Pros:** Explicit-only sync (`POST /api/sync`) avoids any latency impact on Copilot; automatic sync on every call removes the need for a sync button.
*   **Cons:** Explicit-only sync causes Hindsight `recall` to miss locally saved calls when users forget to click sync; unbounded automatic sync stalls Copilot during Hindsight outages.
*   **Reason for Rejection:** Rejected by author: hybrid sync (a 4s bounded pre-recall flush for the active deal plus a manual `POST /api/sync` button for bulk sync) balances freshness with bounded latency.

### Alternative F: Hard Account Deletion or Create-Only Custom Deals

*   **Pros:** Hard deletion frees disk and remote `deal-<id>` banks immediately; create-only avoids any removal UI/API logic.
*   **Cons:** Hard deletion cannot be undone and leaves orphaned remote banks if Hindsight is offline during deletion; create-only prevents hiding mistyped or throwaway test deals.
*   **Reason for Rejection:** Rejected by author: reversible soft archiving (`archived: true` via `PATCH /api/accounts/[id]`) lets users clean up their switcher without destructive remote delete races.

### Alternative G: Blocking Copilot at 0 Calls or Locking Closed Objections

*   **Pros:** Requiring Call #1 guarantees `deal-<id>` recall is non-empty; terminal `closed` objections keep historical status monotonic.
*   **Cons:** Blocking at 0 calls prevents reps from generating a pre-Call #1 discovery brief for a new deal; terminal `closed` status prevents recovering from accidental clicks or reopened buyer objections.
*   **Reason for Rejection:** Rejected by author: allowing 0-call cold-start Copilot briefs and bidirectional `open <-> mitigated <-> closed` transitions (with authoritative prompt status separation) supports real deal workflows cleanly.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy:**
    *   Harden `lib/anonymize.ts` so `playbook-global` promotions strip full and corporate-suffix-trimmed company names (`\b`-bounded), `account.id`, all `account.stakeholders` and extracted speaker names (skipping titles `dr`, `mr`, `ms`, `mrs`, `prof`, `jr`, `sr` and avoiding short common-word corruption), emails, URLs/domains, and phone numbers, while omitting raw `call.summary` fallback text and never writing `rawTranscript` to Hindsight.
    *   Store API keys solely in `.env.local` (server-side) and exclude `.data/` (user deal data and raw transcripts) from git via `.gitignore`.
*   **Performance & Latency:**
    *   Cap `POST /api/calls/extract` input at `35,000` characters, bound pre-recall pending-item flush in `POST /api/copilot` to `4,000 ms`, and omit `rawTranscript` from fallback `recall()` scoring so retrieval latency stays proportional to concise call digests.
*   **Reliability, Rollout & Rollback:**
    *   Protect `DEALMEMORY_DATA_DIR/dealmemory.json` with an in-process async mutex, temp-file write + `EPERM`/`EBUSY`-retried rename, `schemaVersion: 1` forward hydration, and corrupt-file quarantine (`.corrupt.<timestamp>`) surfaced in `/api/health`.
    *   Isolate `tests/api-e2e.mjs` using a temporary `DEALMEMORY_DATA_DIR` so automated verification never modifies or deletes user deals in `.data/`.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `.gitignore` & `.env.local.example` (Modify)

*   **Type / Scope:** Repository & Environment Configuration
*   **Proposed Changes:** Add `/.data/` to `.gitignore` so local persisted deal data, raw transcripts, and `.corrupt.*` recovery backups are never committed. Document optional `DEALMEMORY_DATA_DIR=.data` in `.env.local.example`.
*   **Rationale:** Keeps user workspace data isolated from git history and allows overriding the persistence directory in tests.

#### 2. `types/deal.ts` (Modify)

*   **Type / Scope:** Shared Domain Contracts
*   **Proposed Changes:**
    *   Widen `AccountId` to `string` and export `SEEDED_ACCOUNT_IDS = ['finledger', 'paypulse', 'healthgrid'] as const`.
    *   Add `DealOrigin = 'example' | 'user'`, `SyncStatus = 'synced_live' | 'pending_live' | 'fallback_only'`, `CopilotTelemetryMode = MemoryMode | 'bypassed'`, and `ObjectionTransition` (`{ fromStatus, toStatus, callNumber?, tacticUsed?, updatedAt }`).
    *   Extend `DealAccount` with `origin: DealOrigin`, `archived?: boolean`, `createdAt: string`, `updatedAt: string`.
    *   Extend `DealObjection` with `mitigatedInCallNumber?: number`, `updatedAt?: string`, `statusHistory?: ObjectionTransition[]`, `syncStatus?: SyncStatus`, `lastSyncError?: string`.
    *   Extend `CallNote` with `syncStatus?: SyncStatus`, `lastSyncError?: string`, `clientRequestId?: string`, and `rawTranscript?: string`.
    *   Extend `CrossDealPattern` with `origin?: DealOrigin`, `sourceAccountOrigin?: DealOrigin`, `syncStatus?: SyncStatus`, `lastSyncError?: string`.
    *   Add `ExtractCallRequest`, `ExtractCallResponse` (including `extractionMode: 'live' | 'fallback'`, `suggestedObjectionStatus?`, `resolvesObjectionId?`, `warnings`), `SyncResponse`, and extend `CopilotRequest` (`includePlaybook?: boolean`) and `CopilotResponse.telemetry` (`hindsightMode: CopilotTelemetryMode`, `requestId`, `pendingSyncCount`).
*   **Rationale:** Eliminates hardcoded 3-account unions and encodes provenance, sync state, and lifecycle history across API and UI layers.

#### 3. `data/seed.ts` (Modify)

*   **Type / Scope:** Example Fixtures
*   **Proposed Changes:** Populate `origin: 'example'`, `archived: false`, `createdAt`, `updatedAt`, and initial `syncStatus: 'fallback_only'` on `SEED_ACCOUNTS` and `SEED_PATTERNS`, ensuring `createInitialAccounts()` and `createInitialPatterns()` continue returning deep clones via `structuredClone`.
*   **Rationale:** Distinguishes seeded example records cleanly from user-created records during scoped resets and UI grouping.

#### 4. `lib/format.ts` (Create)

*   **Type / Scope:** Shared Formatting & Validation Utilities
*   **Proposed Changes:** Centralize `formatCallContent(account, call)`, `formatObjectionStatusContent(account, objection, transition)`, `toIsoTimestamp(dateStr)`, `slugifyAccountId(name, existingIds)` (generating `^[a-z0-9][a-z0-9-]{1,48}$` slugs avoiding collisions with `SEEDED_ACCOUNT_IDS`), `parsePlainJsonObject(request)`, and `VALID_OBJECTION_CATEGORIES` / `CATEGORY_LABELS`.
*   **Rationale:** Removes duplicated formatting and validation helpers between `app/api/seed/route.ts`, `app/api/calls/route.ts`, `app/api/copilot/route.ts`, and `components/DealTimelinePane.tsx`, while ensuring `[Call #N]` and `[OBJECTION_STATUS]` formatting remains consistent for `extractCallNumber()`.

#### 5. `lib/anonymize.ts` (Create)

*   **Type / Scope:** Playbook PII Scrubbing Module
*   **Proposed Changes:** Extract `anonymizeForPlaybook(text, account, stakeholderName, stakeholderRole, extraSpeakers?)` from `app/api/calls/route.ts` and return `{ redactedText, redactionsApplied, redactionCategories }`. Scrub `\b`-bounded `account.name` and corporate-suffix-stripped company stems (`Inc`, `LLC`, `Corp`, `Ltd`, `Technologies`, `Systems`, `Cloud`), `account.id`, full stakeholder names and transcript speaker names (expanding ignored titles to `dr`, `mr`, `ms`, `mrs`, `prof`, `jr`, `sr` and blocking standalone common-word corruption like `Mark`/`Will`/`Grant`/`May`), plus emails, URLs/domains, and phone numbers. Scrub `persona` as well and remove fallback promotion of unredacted `call.summary` when `tacticUsed` is empty.
*   **Rationale:** Prevents unlisted transcript attendees, domains, and contact details from leaking into `playbook-global`.

#### 6. `lib/store.ts` (Modify)

*   **Type / Scope:** Single Atomic Disk Persistence & State Store
*   **Proposed Changes:**
    *   Store a `schemaVersion: 1` envelope (`{ schemaVersion, accounts, patterns, lastSeedMode, hindsightSeededAt, lastWriteError?, corruptRecoveryWarning? }`) in `path.join(process.env.DEALMEMORY_DATA_DIR || path.join(process.cwd(), '.data'), 'dealmemory.json')`.
    *   Wrap all mutating operations (`createUserAccount`, `setAccountArchived`, `addCallNote`, `updateObjectionStatus`, `addPattern`, `resetExampleData`, `markSeeded`, `updateSyncStatuses`) in an async write mutex (`withStoreLock`) using write-to-temp-file plus `EPERM`/`EBUSY`-retried rename.
    *   On startup hydration, infer `origin: 'example'` for `SEEDED_ACCOUNT_IDS` and `'user'` otherwise on legacy records; on corrupt JSON, move the file to `dealmemory.json.corrupt.<timestamp>`, re-initialize with example fixtures, and surface `corruptRecoveryWarning` in `/api/health`.
    *   Update `addCallNote` to use `crypto.randomUUID()` for `id` (supporting `clientRequestId` idempotency), auto-upsert `{ name, role }` into `account.stakeholders`, and handle optional `resolvesObjectionId` + `resolutionStatus` instead of always appending duplicate `open` objections.
    *   Add `updateObjectionStatus(accountId, objectionId, { status, resolutionTactic?, callNumber? })` supporting bidirectional `open <-> mitigated <-> closed` transitions (clearing `closedInCallNumber` when reopened).
    *   Add `resetExampleData(scope: 'examples' | 'all', stageCallLimit)` to reset only `origin: 'example'` accounts and patterns when `scope === 'examples'`, plus `listPendingSyncItems(accountId?)` and `getStorageDiagnostics()`.
*   **Rationale:** Eliminates restart data loss, concurrent `callNumber` / file-write races, and destructive wipes of user data.

#### 7. `lib/hindsight.ts` (Modify)

*   **Type / Scope:** Hindsight Memory Client, Unified Fallback & Sync Outbox
*   **Proposed Changes:**
    *   Remove `globalThis.__dealMemoryHindsightFallback`; serve fallback `recall()` and `reflect()` directly from `getAccounts()` and `getPatterns()` in `lib/store.ts` (excluding `rawTranscript` from token scoring and formatting `[OBJECTION_STATUS]` entries).
    *   Propagate `ensureBank()` warnings into `retain()` and mark `hadLiveError = true` on failed non-404/405 `DELETE` calls in `resetHindsightDemoMemory()`.
    *   Replace `retainPlaybookPattern` / `resetHindsightDemoMemory` reset behavior so `'examples'` scope never deletes `playbook-global` if `origin: 'user'` patterns exist (upserting example patterns by deterministic `documentId` instead).
    *   Use immutable `${bankId}-call-${call.id}` `documentId`s for newly logged calls and `${bankId}-obj-${objId}-${seq}` for `[OBJECTION_STATUS]` events.
    *   Add `syncPendingItems(options?: { accountId?: string; timeoutMs?: number })` for bounded (`4,000 ms`) active-account pre-recall flushing and full bulk sync, updating `syncStatus` in `lib/store.ts` and recording `lastRuntimeHindsightMode` / `lastHindsightError`.
*   **Rationale:** Eliminates split-brain fallback state, surfaces real upstream errors, and implements hybrid outbox reconciliation.

#### 8. `lib/groq.ts` (Modify)

*   **Type / Scope:** Groq LLM Inference & Structured Transcript Extraction
*   **Proposed Changes:**
    *   Parameterize `callGroqModel` for JSON extraction (`max_tokens: 1536`, `temperature: 0.15`, markdown-fence + `<think>` stripping, and retry/cascade across `GROQ_PRIMARY_MODEL` -> `GROQ_FALLBACK_MODEL`).
    *   Add `extractCallFromRawText({ account, rawText })`: enforces `rawText.length <= 35000`, sends compact account stakeholder + existing `open`/`mitigated` objection context to Groq, validates parsed JSON against `ExtractCallResponse` fields, and falls back to a deterministic local regex/heuristic extractor (`Speaker (Role):`, currency/ARR tokens, objection category keywords) when Groq is unconfigured or fails.
    *   Update `buildMemoryGroundedPrompt` to inject authoritative `account.objections` separated into **Active (`open` / `mitigated`)** and **Settled (`closed`)**, handle `0`-call metadata-only cold starts, and track `lastRuntimeGroqMode` / `lastGroqError`.
*   **Rationale:** Enables safe two-step raw transcript extraction with offline fallback and ensures Copilot reflects live objection transitions.

#### 9. `app/api/accounts/route.ts` & `app/api/accounts/[id]/route.ts` (Modify / Create)

*   **Type / Scope:** Account Management API Routes
*   **Proposed Changes:**
    *   Update `GET /api/accounts` to support `?includeArchived=true`, returning `{ accounts, archivedCount, patterns, totalCalls }`.
    *   Add `POST /api/accounts` accepting `{ name, industry, dealValueArr?, targetCloseQuarter?, summary? }`, creating a `origin: 'user'` account with a collision-safe slug and returning `201 { account }`.
    *   Create `PATCH /api/accounts/[id]` accepting `{ archived: boolean }`, rejecting `origin: 'example'` accounts with `403`, missing IDs with `404`, and invalid payloads with `400`.
*   **Rationale:** Supports creating and soft-archiving custom deals alongside example accounts.

#### 10. `app/api/accounts/[id]/objections/[objectionId]/route.ts` (Create)

*   **Type / Scope:** Objection Lifecycle API Route
*   **Proposed Changes:** Implement `PATCH` accepting `{ status: 'open' | 'mitigated' | 'closed', resolutionTactic?, callNumber? }`, validating account (`404` if missing) and objection (`404` if missing), calling `updateObjectionStatus()` in `lib/store.ts`, retaining a compact `[OBJECTION_STATUS]` event into `deal-<id>` with `syncStatus` tracking, and returning `{ objection, account, syncStatus, warnings }`.
*   **Rationale:** Provides direct UI/API objection resolution synced to both disk and Hindsight.

#### 11. `app/api/calls/extract/route.ts` & `app/api/calls/route.ts` (Create / Modify)

*   **Type / Scope:** Call Extraction & Ingestion API Routes
*   **Proposed Changes:**
    *   Create `POST /api/calls/extract` accepting `{ accountId, rawText }`: validates account (`400` malformed slug / `404` missing account) and `1 <= rawText.trim().length <= 35000`, invokes `extractCallFromRawText`, and returns `{ draft, extractionMode, modelUsed, latencyMs, requestId, warnings }`.
    *   Update `POST /api/calls` to remove `VALID_ACCOUNT_IDS` (`400` malformed slug / `404` missing account), accept optional `rawTranscript`, `clientRequestId`, `resolvesObjectionId`, `resolutionStatus`, use `lib/format.ts` and `lib/anonymize.ts`, set explicit `syncStatus` on the retained call and any promoted pattern, and return `201 { call, account, hindsightMode, syncStatus, redactionSummary, requestId, warnings }`.
*   **Rationale:** Enables two-step transcript pre-fill, idempotent saves, and scrubbed playbook promotion.

#### 12. `app/api/copilot/route.ts`, `app/api/seed/route.ts`, `app/api/sync/route.ts`, `app/api/health/route.ts` (Modify / Create)

*   **Type / Scope:** Copilot, Seed, Sync & Telemetry API Routes
*   **Proposed Changes:**
    *   `app/api/copilot/route.ts`: Remove `VALID_ACCOUNT_IDS` (`400` malformed / `404` missing); set `hindsightMode: 'bypassed'` when `memoryEnabled === false`; support `includePlaybook?: boolean`; run bounded (`4,000 ms`) `syncPendingItems({ accountId, timeoutMs: 4000 })` before `recall`; skip empty `deal-<id>` calls when `account.calls.length === 0`; apply stage replay limits only when `account.origin === 'example'`; pass authoritative stage-appropriate `account.objections` to Groq; return `requestId`, `pendingSyncCount`, and `warnings`.
    *   `app/api/seed/route.ts`: Accept `{ stage?: 1 | 5 | 20, scope?: 'examples' | 'all' }` (defaulting `scope` to `'examples'`), call `resetExampleData(scope, stage)`, reset only `deal-finledger`, `deal-paypulse`, `deal-healthgrid` (plus `playbook-global` only if `scope === 'all'` or no user patterns exist), upsert example patterns, and return baseline + `exampleAccountCount` / `customAccountCount` counters.
    *   `app/api/sync/route.ts` (Create): Implement `POST /api/sync` calling `syncPendingItems()` across all pending calls, objection updates, and patterns, returning `{ ok, syncedCount, remainingPending, hindsightMode, warnings }`.
    *   `app/api/health/route.ts`: Return real runtime `hindsight.mode` / `groq.mode`, `lastHindsightError`, `lastGroqError`, and `storage` (`dataDir`, `schemaVersion`, `exampleAccountCount`, `customAccountCount`, `pendingSyncCount`, `corruptRecoveryWarning`).
*   **Rationale:** Aligns Copilot, resets, sync reconciliation, and health observability with local-first multi-deal state.

#### 13. `components/TopBar.tsx`, `components/DealTimelinePane.tsx`, `components/AccountModal.tsx` (Create), `components/CopilotPane.tsx`, `components/RecallInspectorPane.tsx`, `app/page.tsx` (Modify)

*   **Type / Scope:** 3-Pane Dashboard UI
*   **Proposed Changes:**
    *   `components/AccountModal.tsx` (Create): Modal for creating a custom deal (`name`, `industry`, optional `dealValueArr`, `targetCloseQuarter`, `summary`) via `POST /api/accounts`.
    *   `components/TopBar.tsx`: Rename **Reset & Seed Demo** to **Reset Example Deals** (with tooltip/copy clarifying custom deals stay untouched), add **Sync Pending (N)** button calling `POST /api/sync`, remove hardcoded `3 / 18` loading counts, show `Example Replay: Call 1 / 5 / 20` presets only when `activeAccount.origin === 'example'`, and display **All Logged Calls** + **Include Playbook** badge/state when viewing `origin === 'user'` deals.
    *   `components/DealTimelinePane.tsx`: Replace the 3-column tab grid with a grouped switcher (**Your Deals** + **Example Deals** + archived toggle + **New Deal** + **Archive** button for user deals); replace the `stageCallLimit >= 6` magic check with `stageCallLimit >= account.calls.length`; add inline `Open / Mitigated / Closed` controls on objection cards (`PATCH`); add a **Paste Transcript / Raw Notes** tab/drawer inside the call-logging section calling `POST /api/calls/extract` to pre-fill editable fields (`promoteToPlaybook` defaulting `false` on fallback or `open` objections); display `Synced` / `Pending Sync` / `Local Only` call badges.
    *   `components/CopilotPane.tsx`: Add **Include Playbook (`playbook-global`)** toggle for user accounts, generate dynamic quick-prompt chips from the active account's open/mitigated objections and industry (removing the `finledger` fallback), render `telemetry.warnings` banners and clipboard error feedback, and show a **"New call logged — Regenerate"** notice instead of clearing prior results.
    *   `components/RecallInspectorPane.tsx`: Tailor empty states for `origin: 'user'` deals (guiding users to log/extract a call rather than clicking Reset Demo) and handle `hindsightMode: 'bypassed'` and `0`-call cold starts clearly.
    *   `app/page.tsx`: Handle `/api/health` and `/api/accounts` errors with retry banners, wire `AccountModal`, `POST /api/sync`, `PATCH` archive/objection callbacks, and avoid silently wiping `singleResult` / `compareResults` on call log.
*   **Rationale:** Makes real deal creation, transcript review, objection tracking, and sync status clear without crowding the 3-pane layout.

#### 14. `tests/api-e2e.mjs` (Modify)

*   **Type / Scope:** Automated E2E Verification Suite
*   **Proposed Changes:** Point test server runs at an isolated temporary `DEALMEMORY_DATA_DIR`, update unknown-account assertions to match `400` (malformed) / `404` (missing), and add tests covering: `POST /api/accounts` creation, `PATCH /api/accounts/[id]` archiving, `POST /api/calls/extract` heuristic extraction + `35,000`-char validation, `PATCH` bidirectional objection resolution + Copilot prompt reflection, scoped `POST /api/seed` preserving custom deals and user-promoted `playbook-global` patterns, `0`-call cold-start Copilot, and `POST /api/sync` reconciliation.
*   **Rationale:** Verifies both legacy demo invariants and all new working-prototype behaviors without touching `.data/`.

#### 15. `README.md`, `app/README.md`, `app/api/README.md`, `app/api/*/README.md`, `components/README.md`, `data/README.md`, `lib/README.md`, `types/README.md` (Create / Modify)

*   **Type / Scope:** EGM Repository & Package Contracts
*   **Proposed Changes:** Update root `README.md` and existing package READMEs, and create EGM package contracts for `app/api/accounts/[id]/`, `app/api/accounts/[id]/objections/[objectionId]/`, `app/api/calls/extract/`, and `app/api/sync/` documenting all new interfaces, invariants, and side effects.
*   **Rationale:** Keeps EGM documentation synchronized with implementation changes.

### Verification Plan

*   **Compilation / Typecheck:** `npx tsc --noEmit` (must exit `0` with zero TypeScript errors).
*   **Production Build:** `npm run build` (must exit `0`, compiling all pages and dynamic API routes).
*   **E2E / Integration Suite:** Start the production Next.js server with an isolated temp `DEALMEMORY_DATA_DIR` and run `node tests/api-e2e.mjs` covering both fallback mode and live Hindsight Cloud + Groq execution (100% test pass rate, zero unexpected `warnings` in live mode).
*   **Static Analysis & Linting:** Verify `package.json` scripts (`npm run typecheck`, `npm run build`).

--------------------------------------------------------------------------------

*Drafted with EGM*

