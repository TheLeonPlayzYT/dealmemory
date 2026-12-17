# DealMemory — Deal-Cycle Objection & Win-Pattern Agent

**DealMemory** is a longitudinal B2B sales memory and deal-coaching agent built for **HackwithHyderabad 4.0**. Instead of treating every pre-call brief or follow-up email as a stateless prompt, DealMemory persists per-account deal history and anonymized cross-deal winning tactics inside **Hindsight Memory**, and synthesizes grounded executive outputs with **Groq**.

> **Core Capability:** Watch the agent evolve from **Interaction 1 (Cold Start)** → **Interaction 5 (Account Memory)** → **Interaction 20 (Cross-Deal Mastery)**, and toggle **Memory OFF vs. Memory ON** side-by-side to prove the difference between generic LLM templates and memory-grounded deal strategy.

---

## Table of Contents

- [System Overview](#system-overview)
- [Subdirectories & System Boundaries](#subdirectories--system-boundaries)
- [Global Invariants](#global-invariants)
- [Global Side Effects](#global-side-effects)
- [System Verification](#system-verification)
- [Architecture & Data Flow](#architecture--data-flow)
- [How Hindsight Memory Powers DealMemory](#how-hindsight-memory-powers-dealmemory)
- [Local Setup & Quick Start](#local-setup--quick-start)
- [Synthetic Dataset Summary](#synthetic-dataset-summary)
- [API Endpoint Reference](#api-endpoint-reference)
- [Submission Documentation](#submission-documentation)

---

## System Overview

Enterprise B2B sales reps juggle 15+ active deals simultaneously across months of discovery, security reviews, engineering deep dives, and procurement redlines. When an LLM is stateless—or relies on naive single-index vector search—it forgets:

1. **Who raised which objection** (e.g., CISO Tariq Hassan's SOC2 Type II timing concern vs. CFO Maya Lin's Q3 budget freeze).
2. **Which objections are already closed vs. still open** (e.g., avoiding re-pitching resolved security hurdles while focusing on open MSA indemnity redlines).
3. **What actually won similar deals before** across other accounts in the same industry without leaking prospect PII.

DealMemory solves this with a **dual-bank Hindsight Memory architecture** (`deal-<id>` + `playbook-global`), fast **Groq** reasoning (`openai/gpt-oss-120b` with automatic fallback to `qwen/qwen3-32b`), and a **3-pane SaaS dashboard** designed for live inspection.

---

## Subdirectories & System Boundaries

- `app`: [./app/README.md](./app/README.md) — Next.js App Router root layout (`layout.tsx`), client-side 3-pane dashboard (`page.tsx`), and the `./app/api/README.md` HTTP API route subtree (`/api/accounts`, `/api/accounts/[id]`, `/api/accounts/[id]/objections/[objectionId]`, `/api/calls`, `/api/calls/extract`, `/api/copilot`, `/api/health`, `/api/seed`, `/api/sync`).
- `components`: [./components/README.md](./components/README.md) — Client-side React UI panes (`TopBar`, `AccountModal`, `DealTimelinePane`, `CopilotPane`, `RecallInspectorPane`) supporting custom deal creation/archiving, transcript extraction, inline objection transitions, stage gating (`1 | 5 | 20`) on example deals, Before/After rendering, and Recall Inspector display rules.
- `data`: [./data/README.md](./data/README.md) — Static synthetic B2B seed fixtures (`SEED_ACCOUNTS`, `SEED_PATTERNS`) tagged with `origin: 'example'` and `structuredClone` isolation factories (`createInitialAccounts`, `createInitialPatterns`).
- `lib`: [./lib/README.md](./lib/README.md) — Core runtime services: `format.ts` (call/`[OBJECTION_STATUS]` formatting and slug validation), `anonymize.ts` (hardened PII scrubbing for `playbook-global`), `store.ts` (atomic single-file JSON persistence at `${DEALMEMORY_DATA_DIR}/dealmemory.json`), `hindsight.ts` (`retain`, `recall`, `reflect`, `syncPendingItems`, unified store-backed fallback), and `groq.ts` (`generateDealCopilotResponse`, `extractCallFromRawText`, `sanitizeModelOutput`).
- `types`: [./types/README.md](./types/README.md) — Shared TypeScript domain types and API contracts (`AccountId = string`, `DealOrigin`, `SyncStatus`, `ObjectionStatus`, `ObjectionTransition`, `Stakeholder`, `DealObjection`, `CallNote`, `DealAccount`, `CrossDealPattern`, `ExtractCallRequest`, `ExtractCallResponse`, `SyncResponse`, `CopilotRequest`, `CopilotResponse`).

---

## Global Invariants

- **Strict Account Isolation vs. Anonymized Playbook**: Per-prospect calls, stakeholders, pricing, and objections live in isolated account banks (`deal-<id>`), while `playbook-global` stores only anonymized `{industry, persona, objection, tactic, outcome}` patterns (`anonymizeForPlaybook` in `lib/anonymize.ts` scrubs company names/stems, account IDs, stakeholder/speaker names, emails, domains, and phones).
- **Stage-Safe Replay vs. Custom User Deals**: When `stageCallLimit` (`1` or `5`) is below total account calls on `origin: 'example'` accounts, `/api/copilot` filters recalled facts via `extractCallNumber(fact) <= stageCallLimit`, synthesizes stage-scoped reflections locally, and skips `playbook-global` when `stageCallLimit < 20`. User-created (`origin: 'user'`) deals run across all logged calls with an explicit `includePlaybook` toggle and support `0`-call cold starts.
- **String-Serialized Hindsight Metadata**: `retain()` in `lib/hindsight.ts` normalizes all `metadata` values via `serializeMetadata()` to strings (dropping `undefined`/`null`) to satisfy Hindsight Cloud's schema.
- **Explicit Live, Pending, Fallback & Bypassed Telemetry**: Both Hindsight (`live` | `fallback` | `bypassed`) and Groq (`openai/gpt-oss-120b` → `qwen/qwen3-32b` → `deterministic-local-fallback`) degrade cleanly without throwing and track per-item `syncStatus` (`synced_live` | `pending_live` | `fallback_only`) plus `warnings` in `/api/health`, `/api/calls`, `/api/sync`, and `/api/copilot`.
- **Single-Source Domain Contracts**: All frontend panes, API routes, seed fixtures, and library helpers share type definitions from `types/deal.ts`, with `AccountId = string` and `SEEDED_ACCOUNT_IDS = ['finledger', 'paypulse', 'healthgrid']`.

---

## Global Side Effects

- **Hindsight Memory Cloud I/O**: Outbound `PUT`/`POST`/`DELETE` HTTP requests to `{HINDSIGHT_BASE_URL}/v1/default/banks/{bankId}*` (default `https://api.hindsight.vectorize.io`) with Bearer auth (`HINDSIGHT_API_KEY`).
- **Groq Chat Completions I/O**: Outbound `POST` HTTP requests to `https://api.groq.com/openai/v1/chat/completions` with Bearer auth (`GROQ_API_KEY`) and 20s timeout.
- **Local Atomic JSON Store**: Reads/mutates `${DEALMEMORY_DATA_DIR}/dealmemory.json` (default `.data/dealmemory.json`) under an async write mutex (`withStoreLock`) across `/api/seed`, `/api/accounts`, `/api/accounts/[id]`, `/api/accounts/[id]/objections/[objectionId]`, `/api/calls`, `/api/sync`, `/api/health`, and `/api/copilot`.
- **Browser Client Side Effects**: Client mount fetches `/api/health` and `/api/accounts` (`cache: 'no-store'`), triggers `/api/seed`, `/api/calls`, and `/api/copilot`, and writes copied outputs to `navigator.clipboard`.

---

## System Verification

- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs` (against a running Next.js server, e.g. `npm run start`)

---

## Architecture & Data Flow

```text
+-----------------------------------------------------------------------------------+
|                        Next.js App Router 3-Pane Dashboard                        |
|                                                                                   |
|  [TopBar]  Hindsight & Groq Live/Fallback Badges | Stage / Playbook | Sync | Reset   |
+------------------------+------------------------------+---------------------------+
| LEFT PANE              | CENTER PANE                  | RIGHT PANE                |
| Deal & Timeline        | Deal Copilot (Before/After)  | Hindsight Recall Inspector|
| - Example & Your Deals | - Call Brief / Follow-Up     | - Account Facts (deal-*)  |
| - Stakeholders & stance| - Memory OFF vs Memory ON    | - Cross-Deal Win Patterns |
| - Open/Mitigated/Closed| - Side-by-Side Compare       |   (playbook-global)       |
| - Call history (1..N)  | - Latency, Model & Mode tags | - Hindsight Reflect Insight|
| - Log / Extract Call   |                              |                           |
+-----------+------------+---------------+--------------+-------------+-------------+
            |                            |                            ^
            v                            v                            |
+-----------------------------------------------------------------------------------+
|                       Next.js API Routes (`app/api/*`)                            |
|  GET /api/health   GET/POST /api/seed   GET/POST /api/accounts   POST /api/sync   |
|  PATCH /api/accounts/[id]   PATCH /api/accounts/[id]/objections/[objectionId]     |
|  POST /api/calls   POST /api/calls/extract   POST /api/copilot                    |
+------------------------+------------------------------+---------------------------+
                         |                              |
          +--------------+--------------+               +--------------+
          |                             |                              |
          v                             v                              v
+-------------------+       +-----------------------+       +-----------------------+
| Hindsight Bank 1  |       | Hindsight Bank 2      |       | Groq Chat Completions |
| `deal-<id>`       |       | `playbook-global`     |       | 1. openai/gpt-oss-120b|
| Per-account calls |       | Anonymized cross-deal |       | 2. qwen/qwen3-32b     |
| stakeholders,     |       | {industry, persona,   |       | 3. Deterministic local|
| pricing,          |       |  objection, tactic,   |       |    synthesis fallback |
| objections        |       |  outcome} patterns    |       |                       |
+-------------------+       +-----------------------+       +-----------------------+
```

### Request Flow

1. **Seeding (`POST /api/seed`)**: With default `scope: 'examples'`, resets `origin: 'example'` accounts (`finledger`, `paypulse`, `healthgrid`) and their Hindsight banks (`deal-finledger`, `deal-paypulse`, `deal-healthgrid`) while preserving `origin: 'user'` deals and user-promoted `playbook-global` patterns. Retains chronological calls (tagged with `context: "callNumber:<N>"` and deterministic `document_id`s) and upserts anonymized example patterns up to the requested stage (`1`, `5`, or `20`).
2. **Live Call Logging (`POST /api/calls` & `POST /api/calls/extract`)**: Optionally extracts a structured draft from a raw transcript (up to 35k chars) for user review, then appends a new `CallNote` (retaining `rawTranscript` locally on disk only), auto-upserts the stakeholder, immediately calls Hindsight `retain` on `deal-<id>`, and—if **Promote tactic to `playbook-global`** is enabled—runs `anonymizeForPlaybook` (`lib/anonymize.ts`) to scrub company names/stems, `accountId`, stakeholder/speaker names, emails, domains, and phones before calling `retainPlaybookPattern` on `playbook-global`.
3. **Deal Copilot (`POST /api/copilot`)**:
   - **Memory OFF**: Skips Hindsight completely and sends only account industry + task type to Groq (`lib/groq.ts`), returning empty recall/reflection arrays.
   - **Memory ON**: Calls Hindsight `recall` on `deal-<id>`, filters recalled facts by `stageCallLimit` (`callNumber <= stageCallLimit` so future resolutions never leak into Call 1 or Call 5), queries `playbook-global` (`recall` + `reflect`) at Call 20+, and grounds the Groq prompt with recalled facts, cross-deal patterns, and Hindsight reflection.

---

## How Hindsight Memory Powers DealMemory

DealMemory uses all three Hindsight memory primitives implemented in `lib/hindsight.ts`:

| Hindsight Verb | Endpoint (`{HINDSIGHT_BASE_URL}/v1/default/banks/{bankId}/...`) | Role in DealMemory |
| :--- | :--- | :--- |
| **`retain`** | `POST /memories` | Persists each chronological call note (summary, stakeholder, pricing, objection, tactic, outcome) into `deal-<id>` with deterministic `document_id`s, and stores anonymized win patterns into `playbook-global`. |
| **`recall`** | `POST /memories/recall` | Retrieves relevant account facts from `deal-<id>` and matching cross-deal tactics from `playbook-global` using Hindsight's multi-strategy retrieval (`max_tokens`, `budget`). |
| **`reflect`** | `POST /reflect` | Synthesizes higher-order strategic takeaways across accumulated account memories and cross-deal playbook evidence, surfaced directly in the Right Pane. |

### The Interaction 1 → 5 → 20 Learning Curve

- **Call 1 — Cold Start (`stageCallLimit = 1`)**: Only Call 1 is visible; `playbook-global` is skipped. Copilot prepares a sensible discovery brief without pretending to know future objections or cross-deal shortcuts.
- **Call 5 — Account Memory (`stageCallLimit = 5`)**: Calls 1–5 are active; `playbook-global` is still skipped. Copilot recalls specific stakeholder stances (e.g., CFO Maya Lin's Q3 budget freeze + 12-month ROI payback requirement, CISO Tariq Hassan's SOC2 Type II timeline) and recognizes which tactics closed or mitigated earlier objections.
- **Call 20 — Cross-Deal Mastery (`stageCallLimit = 20` / full history)**: Full account timeline plus `playbook-global` are active. Copilot combines account-specific memory with anonymized multi-deal proof (e.g., *"Send 2-page security & architecture brief + auditor bridge letter upfront → closed security objection 75% faster across 4 Fintech deals"*).

### Resilient Local Fallback & Telemetry Transparency

Every `retain` call persists directly to the single atomic local store (`lib/store.ts`), and `lib/hindsight.ts` serves fallback `recall`/`reflect` directly from `getStoreState()` (scoring structured call digests and `[OBJECTION_STATUS]` entries while omitting `rawTranscript`). Meanwhile, `lib/groq.ts` cascades `openai/gpt-oss-120b` → `qwen/qwen3-32b` → deterministic local synthesis (also sanitizing any `<think>...</think>` reasoning blocks). Both `/api/health` and every `/api/copilot` response explicitly report `hindsightMode` (`live` | `fallback` | `bypassed`), `groqMode` (`live` | `fallback`), `modelUsed`, `latencyMs`, `pendingSyncCount`, and `warnings` so live API execution vs. fallback is always transparent.

---

## Local Setup & Quick Start

### 1. Prerequisites

- **Node.js 20+** and **npm**
- A **Hindsight** API key from [ui.hindsight.vectorize.io](https://ui.hindsight.vectorize.io) *(optional for offline fallback demo, required for live Hindsight)*
- A **Groq** API key from [console.groq.com](https://console.groq.com) *(optional for offline fallback demo, required for live LLM inference)*

### 2. Configure Environment Variables

Copy `.env.local.example` to `.env.local` in `G:\KMIT\Hack With HYD 4`:

```powershell
Copy-Item .env.local.example .env.local
```

Edit `.env.local` with your credentials:

```dotenv
# Hindsight Memory Cloud (https://ui.hindsight.vectorize.io)
HINDSIGHT_API_KEY=hsk_your_hindsight_api_key_here
HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io

# Groq API (https://console.groq.com)
GROQ_API_KEY=gsk_your_groq_api_key_here
```

### 3. Install & Run

```powershell
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 4. Seed Demo Memory

Click **Reset Example Deals** in the top navigation bar (which calls `POST /api/seed` with `scope: 'examples'`, leaving any custom deals and user-promoted patterns intact). Check the status badges in the Top Bar to confirm `Hindsight: Live` and `Groq: Live` (or `Fallback` if running without keys).

---

## Synthetic Dataset Summary

Defined in `data/seed.ts`, DealMemory includes **3 realistic B2B enterprise accounts**, **18 chronological calls**, **9 stakeholders**, **9 tracked objections**, and **5 anonymized cross-deal win patterns**:

| Account | Industry | Deal Value & Target | Calls | Key Stakeholders | Core Objections & Resolution Arc |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FinLedger** (`finledger`) | Fintech (Series B) | $180k ARR · Q3 2026 | 6 | Devon Brooks (VP Eng, champion), Maya Lin (CFO, skeptic), Tariq Hassan (CISO, blocker) | Q3 budget freeze & 12-month payback (*mitigated* via 2-phase ramp); SOC2 Type II audit delay (*closed* in 5 days via 2-page security brief + bridge letter); MSA 3x super-cap indemnity (*open*). |
| **PayPulse** (`paypulse`) | Enterprise Payments / Fintech | $260k ARR · Q4 2026 | 6 | Marcus Vance (VP Product, champion), Priya Nair (Security Architect, neutral), Elena Rostova (Head of Procurement, blocker) | Pre-holiday Nov 15 code freeze (*mitigated*); PCI-DSS scope & SOC2 timing (*closed* via 2-page security brief); multi-entity pricing & 20% SLA penalty cap (*open*, 3-subsidiary (US/UK/SG) $260k floor proposed). |
| **HealthGrid** (`healthgrid`) | Healthcare SaaS (Series C) | $210k ARR · Q4 2026 | 6 | Dr. Rachel Kim (CMIO, champion), Samir Patel (VP Eng, skeptic), Linda Cho (VP Compliance & Legal, blocker) | HL7/FHIR <50ms latency & AWS PrivateLink (*closed* at 31ms p95 via 48h synthetic load test); HIPAA BAA subprocessor notice (*mitigated* via pre-redlined addendum); 15% seasonal burst buffer (*open*). |

### `playbook-global` Anonymized Win Patterns (5 Patterns)

1. **Fintech · CFO & CISO**: SOC2 Type II timing → Send 2-page security & architecture brief + bridge letter upfront → *Closed 75% faster (5 days vs. 20 days across 4 Fintech deals)*.
2. **Fintech · CFO**: Q3/Q4 budget freeze → 2-phase ramp (pilot credits rolled 100% into Year 1) + 12-month TCO payback sheet → *Unlocked CFO approval in 80% of stalled mid-cycle Fintech deals*.
3. **Enterprise Payments · Head of Procurement**: Multi-entity pricing & SLA penalty caps → Single committed floor with quarterly true-up instead of unit-rate discounting → *2.1x close rate*.
4. **Healthcare SaaS · VP Compliance & Legal**: HIPAA BAA subprocessor & indemnification delay → Pre-redlined BAA addendum + 30-day notice upfront → *Cut legal cycle by 11 days on average*.
5. **Healthcare SaaS · VP Engineering**: HL7/FHIR latency & PHI boundary → 48-hour synthetic FHIR load benchmark over AWS PrivateLink before procurement → *Eliminated technical veto*.

---

## API Endpoint Reference

| Method & Path | Purpose | Key Payload / Response Fields |
| :--- | :--- | :--- |
| `GET /api/health` | Runtime configuration & storage diagnostics | `{ status, hindsight, groq, store, storage }` |
| `GET /api/seed` | Inspect current Hindsight seed status | `{ accountCount, totalCalls, patternCount, lastSeedMode, hindsightSeededAt, exampleAccountCount, customAccountCount }` |
| `POST /api/seed` | Scoped reset & seed (`examples` or `all`) | Body: `{ stage?: 1 \| 5 \| 20, scope?: 'examples' \| 'all' }`. Returns `{ ok, mode, stage, scope, accountsSeeded, callsSeeded, patternsSeeded, exampleAccountCount, customAccountCount, warnings }` |
| `GET /api/accounts` | Fetch accounts, objections, calls, patterns | Query: `?includeArchived=true`. Returns `{ accounts, archivedCount, patterns, totalCalls }` |
| `POST /api/accounts` | Create custom user deal account | Body: `{ name, industry, dealValueArr?, targetCloseQuarter?, summary? }`. Returns `201 { account }` |
| `PATCH /api/accounts/[id]` | Soft-archive or restore user deal | Body: `{ archived: boolean }`. Returns `{ account }` (`403` on example deals) |
| `PATCH /api/accounts/[id]/objections/[objectionId]` | Transition objection (`open <-> mitigated <-> closed`) | Body: `{ status, resolutionTactic?, callNumber? }`. Returns `{ objection, account, syncStatus, warnings }` |
| `POST /api/calls/extract` | Extract structured draft from raw transcript | Body: `{ accountId, rawText }` (max 35k chars). Returns `{ draft, extractionMode, modelUsed, latencyMs, requestId, warnings }` |
| `POST /api/calls` | Log a live call note & retain to Hindsight | Body: `{ accountId, title, stakeholderName, stakeholderRole, summary, outcome, rawTranscript?, clientRequestId?, resolvesObjectionId?, resolutionStatus?, promoteToPlaybook?, ... }`. Returns `201 { call, account, hindsightMode, syncStatus, redactionSummary, requestId, warnings }` |
| `POST /api/sync` | Flush queued pending items to Hindsight | Returns `{ ok, syncedCount, remainingPending, hindsightMode, warnings }` |
| `POST /api/copilot` | Generate Call Brief / Follow-Up Email | Body: `{ accountId, taskType: 'call_brief' \| 'follow_up_email', prompt?, memoryEnabled, stageCallLimit?, includePlaybook? }`. Returns `CopilotResponse` |

---

## Submission Documentation

- [`docs/designs/SITEMAP.md`](./docs/designs/SITEMAP.md) — Registry of concepts briefs and technical design specifications in `docs/designs/`.
- [`docs/HINDSIGHT_MEMORY_EXPLANATION.md`](./docs/HINDSIGHT_MEMORY_EXPLANATION.md) — Deep dive into why stateless LLMs and naive RAG fail in enterprise sales, our dual-bank Hindsight architecture, and `retain`/`recall`/`reflect` implementation details.
- [`docs/DEMO_WALKTHROUGH_SCRIPT.md`](./docs/DEMO_WALKTHROUGH_SCRIPT.md) — 60-second pitch and 3-minute live demo script covering Before/After and Interaction 1 → 5 → 20.
- [`docs/VERIFICATION_REPORT.md`](./docs/VERIFICATION_REPORT.md) — End-to-end execution results against the running application.
