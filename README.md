# DealMemory

DealMemory is a B2B sales deal-memory and call-prep application built for HackwithHyderabad 4.0. It stores per-account call history and anonymized cross-deal tactics in Hindsight Memory, persists state locally in JSON, and generates pre-call briefs and follow-up emails using Groq.

The application lets you toggle memory off and on side-by-side, and replay example deals at three stages (Call 1, Call 5, and Call 20) to see how accumulated context changes the generated output.

---

## Table of Contents

- [What Problem It Solves](#what-problem-it-solves)
- [How It Works](#how-it-works)
- [Project Structure](#project-structure)
- [How Hindsight Memory Fits Into the System](#how-hindsight-memory-fits-into-the-system)
- [How the Application Handles a Call](#how-the-application-handles-a-call)
- [Running Locally](#running-locally)
- [Demo Dataset](#demo-dataset)
- [API Endpoints](#api-endpoints)
- [Verification](#verification)
- [Additional Documentation](#additional-documentation)

---

## What Problem It Solves

B2B sales cycles span months of discovery calls, security reviews, engineering evaluations, and legal redlines across multiple stakeholders. When an LLM generates a pre-call brief or follow-up email without persistent, structured memory, it misses three things:

1. Which stakeholder raised a specific concern (for example, a CISO's SOC2 Type II timeline vs. a CFO's budget freeze).
2. Which objections have already been mitigated or closed vs. which ones are still open.
3. What tactics worked on similar objections in other deals, without exposing customer names or PII across accounts.

DealMemory addresses this by separating per-account memory (`deal-<id>`) from anonymized cross-deal patterns (`playbook-global`), and by tracking objection state (`open`, `mitigated`, `closed`) explicitly in local storage and Hindsight metadata.

---

## How It Works

```text
+-----------------------------------------------------------------------------------+
|                        Next.js App Router 3-Pane Dashboard                        |
|                                                                                   |
|  [TopBar]  Example Replay (1 | 5 | 20) | Reset | System Telemetry (Hindsight/Groq)|
+------------------------+------------------------------+---------------------------+
| LEFT PANE              | CENTER PANE                  | RIGHT PANE                |
| Deal & Timeline        | Deal Copilot                 | Hindsight Recall Inspector|
| - Example & Your Deals | - Call Brief / Follow-Up     | - Account Facts (deal-*)  |
| - Brief & Stakeholders | - Memory OFF / ON / Compare  | - Cross-Deal Win Patterns |
| - Objections Tracker   | - Prompt & Quick Chips       |   (playbook-global)       |
| - Call Timeline        | - Latency, Model & Mode tags | - Reflect Synthesis       |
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
| Per-account calls,|       | Anonymized cross-deal |       | 2. qwen/qwen3-32b     |
| stakeholders,     |       | {industry, persona,   |       | 3. Deterministic local|
| pricing,          |       |  objection, tactic,   |       |    synthesis fallback |
| objections        |       |  outcome} patterns    |       |                       |
+-------------------+       +-----------------------+       +-----------------------+
```

Every write operation updates an atomic JSON store at `${DEALMEMORY_DATA_DIR}/dealmemory.json` (defaulting to `.data/dealmemory.json`) under an async write lock (`withStoreLock` in `lib/store.ts`). Hindsight Cloud and Groq are called over HTTP; if either service is unconfigured or unavailable, the application falls back to local retrieval and deterministic synthesis without throwing.

---

## Project Structure

- [`app/`](./app/README.md): Next.js 15 App Router layout (`layout.tsx`), 3-pane dashboard (`page.tsx`), and HTTP API routes under `app/api/`.
- [`components/`](./components/README.md): Client-side React components (`TopBar.tsx`, `AccountModal.tsx`, `DealTimelinePane.tsx`, `CopilotPane.tsx`, `RecallInspectorPane.tsx`).
- [`data/`](./data/README.md): Synthetic B2B seed fixtures (`SEED_ACCOUNTS`, `SEED_PATTERNS`) in `data/seed.ts`, tagged with `origin: 'example'`, plus `structuredClone` factories (`createInitialAccounts`, `createInitialPatterns`).
- [`lib/`](./lib/README.md):
  - `format.ts`: Call and `[OBJECTION_STATUS]` formatting and slug validation.
  - `anonymize.ts`: Scrubs company names, stems, account IDs, stakeholder/speaker names, emails, domains, and phone numbers before writing to `playbook-global`.
  - `store.ts`: Atomic single-file JSON persistence with `withStoreLock`.
  - `hindsight.ts`: `retain`, `recall`, `reflect`, `syncPendingItems`, and store-backed fallback retrieval.
  - `groq.ts`: `generateDealCopilotResponse`, `extractCallFromRawText`, and output sanitization (including stripping `<think>...</think>` blocks).
- [`types/`](./types/README.md): Shared TypeScript domain types and API contracts in `types/deal.ts`.
- `tests/api-e2e.mjs`: End-to-end API verification script run against a live Next.js server.

---

## How Hindsight Memory Fits Into the System

Hindsight is used as an external persistent memory store that supplies context during generation; it does not fine-tune or retrain the underlying LLM. DealMemory uses three Hindsight operations implemented in `lib/hindsight.ts`:

| Operation | Hindsight Endpoint | Role in DealMemory |
| :--- | :--- | :--- |
| `retain` | `POST /memories` | Writes chronological call notes (summary, stakeholder, pricing, objection, tactic, outcome) to `deal-<id>` with deterministic `document_id` values, and writes anonymized patterns to `playbook-global`. All metadata values are serialized to strings via `serializeMetadata()`. |
| `recall` | `POST /memories/recall` | Retrieves relevant account facts from `deal-<id>` and matching cross-deal tactics from `playbook-global` using `max_tokens` and `budget` parameters. |
| `reflect` | `POST /reflect` | Synthesizes takeaways across accumulated account memories and cross-deal playbook evidence, displayed in the right-hand Recall Inspector pane. |

### Account Isolation and Cross-Deal Playbook

Per-prospect calls, stakeholders, pricing, and objections are stored in isolated account banks (`deal-<id>`). A separate bank (`playbook-global`) stores only anonymized `{industry, persona, objection, tactic, outcome}` patterns. When a user opts to promote a tactic from a call, `anonymizeForPlaybook` in `lib/anonymize.ts` strips identifying details before calling `retainPlaybookPattern`.

### Fallback and Sync Telemetry

If Hindsight Cloud is unreachable or `HINDSIGHT_API_KEY` is not set, `lib/hindsight.ts` serves `recall` and `reflect` from `getStoreState()` in `lib/store.ts` (scoring structured call digests and `[OBJECTION_STATUS]` entries while omitting `rawTranscript`). Items created while offline are marked `pending_live` or `fallback_only` and can be flushed to Hindsight later via `POST /api/sync`.

Both `/api/health` and `/api/copilot` return explicit telemetry (`hindsightMode`: `live | fallback | bypassed`, `groqMode`: `live | fallback`, `modelUsed`, `latencyMs`, `pendingSyncCount`, and `warnings`).

---

## How the Application Handles a Call

### 1. Logging or Extracting a Call (`POST /api/calls/extract`, `POST /api/calls`)

Users can log a structured call note directly or paste a raw transcript (up to 35,000 characters) into `/api/calls/extract` to populate a draft. On save (`POST /api/calls`):

- The `CallNote` is appended to the local JSON store (with `rawTranscript` kept on disk only).
- The stakeholder is upserted on the account.
- `retain` is called on `deal-<id>`.
- If the user enables **Promote tactic to `playbook-global`**, `anonymizeForPlaybook` scrubs the tactic and retains it in `playbook-global`.

### 2. Stage-Safe Replay (`1 | 5 | 20`)

For `origin: 'example'` accounts, the top bar provides a stage selector (`Call 1: Cold Start`, `Call 5: Account Memory`, `Call 20: Cross-Deal Mastery`). When `stageCallLimit` is below the account's total calls, `/api/copilot` filters recalled facts using `extractCallNumber(fact) <= stageCallLimit`, synthesizes stage-scoped reflections locally, and skips `playbook-global` when `stageCallLimit < 20`. This prevents future call resolutions from leaking into earlier stages.

User-created deals (`origin: 'user'`) run across all logged calls, support 0-call cold starts, and use an explicit `includePlaybook` toggle.

### 3. Generating a Brief or Follow-Up (`POST /api/copilot`)

- **Memory OFF**: Skips Hindsight and sends only the account industry and task type (`call_brief` or `follow_up_email`) to Groq, returning empty recall and reflection arrays.
- **Memory ON**: Recalls facts from `deal-<id>`, queries `playbook-global` when enabled, and passes the retrieved context to Groq.
- **Model Cascade**: `lib/groq.ts` tries `openai/gpt-oss-120b` first, falls back to `qwen/qwen3-32b` on failure, and falls back to deterministic local synthesis if both fail or `GROQ_API_KEY` is missing.

---

## Running Locally

### Prerequisites

- Node.js 20+ and npm
- Optional: a Hindsight API key from [ui.hindsight.vectorize.io](https://ui.hindsight.vectorize.io) (runs in local fallback mode without it)
- Optional: a Groq API key from [console.groq.com](https://console.groq.com) (runs with deterministic local synthesis without it)

### Setup

1. Copy `.env.local.example` to `.env.local`:

   ```bash
   cp .env.local.example .env.local
   ```

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.local.example .env.local
   ```

2. Edit `.env.local` if using live services:

   ```dotenv
   HINDSIGHT_API_KEY=hsk_your_hindsight_api_key_here
   HINDSIGHT_BASE_URL=https://api.hindsight.ai
   GROQ_API_KEY=gsk_your_groq_api_key_here
   DEALMEMORY_DATA_DIR=.data
   ```

3. Install dependencies and start the dev server:

   ```bash
   npm install
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000). Use the reset button in the top bar (`POST /api/seed` with `scope: 'examples'`) to seed or reset the example deals while keeping any custom deals you create.

---

## Demo Dataset

Defined in `data/seed.ts`, the built-in dataset is synthetic and intended for demonstration. The outcome metrics in the seeded playbook patterns are illustrative, not independently verified business results.

The seed data includes 3 example accounts, 18 chronological calls (6 per account), 9 stakeholders, 9 tracked objections, and 5 anonymized cross-deal patterns:

| Account | Industry | Deal Value & Target | Calls | Key Stakeholders | Objections & Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| FinLedger (`finledger`) | Fintech (Series B) | $180k ARR, Q3 2026 | 6 | Devon Brooks (VP Eng, champion), Maya Lin (CFO, skeptic), Tariq Hassan (CISO, blocker) | Q3 budget freeze (mitigated); SOC2 Type II timing (closed); MSA 3x super-cap indemnity (open). |
| PayPulse (`paypulse`) | Enterprise Payments / Fintech | $260k ARR, Q4 2026 | 6 | Marcus Vance (VP Product, champion), Priya Nair (Security Architect, neutral), Elena Rostova (Head of Procurement, blocker) | Nov 15 code freeze (mitigated); PCI-DSS & SOC2 timing (closed); multi-entity pricing & 20% SLA penalty cap (open). |
| HealthGrid (`healthgrid`) | Healthcare SaaS (Series C) | $210k ARR, Q4 2026 | 6 | Dr. Rachel Kim (CMIO, champion), Samir Patel (VP Eng, skeptic), Linda Cho (VP Compliance & Legal, blocker) | HL7/FHIR <50ms latency & AWS PrivateLink (closed); HIPAA BAA subprocessor notice (mitigated); 15% seasonal burst buffer (open). |

---

## API Endpoints

| Method & Path | Purpose | Key Request / Response Fields |
| :--- | :--- | :--- |
| `GET /api/health` | Runtime configuration and storage diagnostics | `{ status, hindsight, groq, store, storage }` |
| `GET /api/seed` | Inspect current seed status | `{ accountCount, totalCalls, patternCount, lastSeedMode, hindsightSeededAt, exampleAccountCount, customAccountCount }` |
| `POST /api/seed` | Reset and seed (`examples` or `all`) | Body: `{ stage?: 1 \| 5 \| 20, scope?: 'examples' \| 'all' }`. Returns `{ ok, mode, stage, scope, accountsSeeded, callsSeeded, patternsSeeded, exampleAccountCount, customAccountCount, warnings }` |
| `GET /api/accounts` | List accounts, objections, calls, and patterns | Query: `?includeArchived=true`. Returns `{ accounts, archivedCount, patterns, totalCalls }` |
| `POST /api/accounts` | Create a custom user deal account | Body: `{ name, industry, dealValueArr?, targetCloseQuarter?, summary? }`. Returns `201 { account }` |
| `PATCH /api/accounts/[id]` | Archive or restore a user deal | Body: `{ archived: boolean }`. Returns `{ account }` (`403` on example deals) |
| `PATCH /api/accounts/[id]/objections/[objectionId]` | Update objection status (`open`, `mitigated`, `closed`) | Body: `{ status, resolutionTactic?, callNumber? }`. Returns `{ objection, account, syncStatus, warnings }` |
| `POST /api/calls/extract` | Extract structured call fields from raw text | Body: `{ accountId, rawText }` (max 35k chars). Returns `{ draft, extractionMode, modelUsed, latencyMs, requestId, warnings }` |
| `POST /api/calls` | Log a call note and retain to Hindsight | Body: `{ accountId, title, stakeholderName, stakeholderRole, summary, outcome, ... }`. Returns `201 { call, account, hindsightMode, syncStatus, redactionSummary, requestId, warnings }` |
| `POST /api/sync` | Flush pending items to Hindsight | Returns `{ ok, syncedCount, remainingPending, hindsightMode, warnings }` |
| `POST /api/copilot` | Generate a Call Brief or Follow-Up Email | Body: `{ accountId, taskType: 'call_brief' \| 'follow_up_email', prompt?, memoryEnabled, stageCallLimit?, includePlaybook? }`. Returns `CopilotResponse` |

---

## Verification

To typecheck, build, and run the end-to-end API suite against a running server (`npm run start`):

```bash
npx tsc --noEmit && npm run build && node tests/api-e2e.mjs
```

---

## Additional Documentation

- [`docs/designs/SITEMAP.md`](./docs/designs/SITEMAP.md): Index of concept briefs and design documents.
- [`docs/HINDSIGHT_MEMORY_EXPLANATION.md`](./docs/HINDSIGHT_MEMORY_EXPLANATION.md): Notes on dual-bank Hindsight memory and `retain`/`recall`/`reflect`.
- [`docs/DEMO_WALKTHROUGH_SCRIPT.md`](./docs/DEMO_WALKTHROUGH_SCRIPT.md): Walkthrough script for Before/After and stage replay.
- [`docs/VERIFICATION_REPORT.md`](./docs/VERIFICATION_REPORT.md): Verification results against the running application.
