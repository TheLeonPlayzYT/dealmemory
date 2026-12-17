# How Hindsight Memory Powers DealMemory

## 1. Why Stateless LLMs & Naive Vector RAG Fail in Multi-Call B2B Sales

Enterprise B2B deals routinely span 6 to 20+ calls across multiple months and competing buyer personas (champion, financial skeptic, security/legal blocker). Both stateless LLMs and standard single-index vector RAG break down in this workflow for four concrete reasons:

1. **Temporal Amnesia (Closed vs. Open Objections):** Naive similarity search retrieves chunks by keyword overlap without understanding state progression. If a CISO blocked the deal over SOC2 Type II timing in Call 4 and cleared it in Call 5, naive RAG may still treat SOC2 as an active blocker—or worse, miss that the *current* blocker in Call 6 is an MSA 3x ARR liability super-cap.
2. **Stakeholder Persona Blindness:** A generic LLM treats "FinLedger" as a monolith. In reality, Devon Brooks (VP Engineering) wants sequence diagrams and SAML specs, Maya Lin (CFO) demands a 4-bullet 12-month TCO payback summary, and Tariq Hassan (CISO) wants a signed bridge letter and pen-test summary.
3. **Cross-Deal Leakage vs. Cross-Deal Learning:** Putting all customer call notes into one shared vector index creates a dangerous confidentiality risk (leaking *FinLedger*'s pricing or CISO's name into a *PayPulse* brief). Conversely, isolating every deal completely prevents the agent from learning winning tactics across accounts.
4. **No Strategic Reflection:** Top-k vector chunks only return raw snippets. Sales reps need synthesized strategic takeaways (*"What objection pattern is repeating here, and which proven tactic resolved it fastest?"*).

DealMemory resolves all four failure modes using **Hindsight Memory's** structured memory banks and its three core operations: `retain`, `recall`, and `reflect`.

---

## 2. Dual-Bank Hindsight Architecture

DealMemory partitions memory into two complementary scopes implemented in `lib/hindsight.ts`:

```text
+-----------------------------------+      +----------------------------------------+
| Account Bank: `deal-<id>`         |      | Global Playbook Bank: `playbook-global`|
| (e.g., `deal-finledger`,          |      | (Shared across all accounts)           |
|  `deal-paypulse`,                 |      |                                        |
|  `deal-healthgrid`)               |      | Stores ONLY anonymized patterns:       |
|                                   |      | {                                      |
| Stores private per-account memory:|      |   industry: "Fintech",                 |
| - Chronological call summaries    |      |   persona: "CFO & CISO",               |
| - Named stakeholder stances       |      |   objection: "SOC2 audit timing...",   |
| - Pricing & ramp terms discussed  |      |   tactic: "Send 2-page brief...",      |
| - Raised objections & resolutions |      |   outcome: "Closed 75% faster (5d)"    |
| - Tagged with callNumber context  |      | }                                      |
+-----------------+-----------------+      +-------------------+--------------------+
                  |                                            |
                  |  Private account recall                    |  Anonymized cross-deal
                  |  (never leaks to other accounts)           |  win-pattern recall & reflect
                  +---------------------+----------------------+
                                        |
                                        v
                        +-------------------------------+
                        | DealMemory Copilot (`groq.ts`)|
                        | Grounded Brief / Follow-Up    |
                        +-------------------------------+
```

### Why This Separation Matters

- **Strict Account Isolation (`deal-<id>`)**: Each prospect (`deal-finledger`, `deal-paypulse`, `deal-healthgrid`) has its own Hindsight memory bank. Stakeholder names, ARR figures, and redlines from FinLedger can never bleed into PayPulse or HealthGrid.
- **Zero-PII Cross-Deal Intelligence (`playbook-global`)**: When a winning tactic is seeded or promoted live via `POST /api/calls` with `promoteToPlaybook: true`, `anonymizeForPlaybook` (`lib/anonymize.ts`) explicitly strips `account.name` (plus corporate-suffix-trimmed stems), `account.id`, all `account.stakeholders` and unlisted transcript speaker names, emails, URLs/domains, and phone numbers, replacing them with `account.industry` and `stakeholderRole` before retaining into `playbook-global`. Every rep benefits from organizational win patterns without violating tenant confidentiality.

---

## 3. How Each Hindsight Verb Is Used (`lib/hindsight.ts`)

All Hindsight calls communicate with `{HINDSIGHT_BASE_URL}/v1/default/banks/{bankId}` (default `https://api.hindsight.vectorize.io`) using `Authorization: Bearer <HINDSIGHT_API_KEY>`.

### A. `retain` — Structured, Idempotent Longitudinal Ingestion

- **Endpoint**: `POST /v1/default/banks/{bankId}/memories` (30s timeout; banks auto-initialized via `PUT /v1/default/banks/{bankId}`).
- **Account Memories (`deal-<id>`)**: Each call note is retained with:
  - Rich narrative `content` covering date, title, stakeholder name/role, summary, pricing discussed, objection raised, tactic used, outcome, and next step.
  - Deterministic `document_id` (`deal-<id>-call-<N>` for seeded example calls; immutable `deal-<id>-call-<call.id>` for newly logged calls, and `deal-<id>-obj-<objectionId>-<seq>` for `[OBJECTION_STATUS]` lifecycle events) so retries and outbox syncs remain idempotent.
  - Explicit temporal/stage tagging: `context: "callNumber:<N>"` and `metadata: { accountId, callNumber }`.
- **Global Playbook Patterns (`playbook-global`)**: Retained via `retainPlaybookPattern()` using an explicit pipe-delimited canonical schema:
  ```text
  [CROSS_DEAL_PATTERN] industry=Fintech | persona=CFO & CISO | objection=SOC2 Type II audit timing & enterprise security delay | tactic=Send 2-page security & architecture brief + auditor bridge letter upfront before formal InfoSec review | outcome=Closed security objection 75% faster (5 days vs 20 days across 4 Fintech deals) | deals=4
  ```

### B. `recall` — TEMPR Multi-Strategy Retrieval & Stage-Safe Filtering

- **Endpoint**: `POST /v1/default/banks/{bankId}/memories/recall` with `{ query, max_tokens: 1500, budget: 'mid' }` (12s timeout).
- **Dual-Bank Retrieval**: During `POST /api/copilot` (when `memoryEnabled: true`), DealMemory executes:
  1. `recall('deal-' + accountId, accountQuery)` to pull relevant account history, stakeholder priorities, pricing discussions, and objection statuses.
  2. `recall('playbook-global', patternQuery)` (enabled at Interaction Stage 20+) to retrieve proven cross-deal tactics matching the account's industry and active objections.
- **Zero Future-Leakage Guardrail**: When demonstrating **Call 1** or **Call 5** (`stageCallLimit < totalCalls`), the API filters recalled account facts strictly by `callNumber <= stageCallLimit` (and drops untagged/later facts) so Call 5 never leaks Call 6 resolutions.
- **3-Tier Pattern Normalization (`parsePatternsFromRecall`)**: Because live Hindsight memory engines may return verbatim pipe-delimited text, structured metadata, or paraphrased semantic facts, `parsePatternsFromRecall()` applies a 3-tier parser:
  1. **Tier 1**: Parse `[CROSS_DEAL_PATTERN] key=value | ...` fields directly.
  2. **Tier 2**: Match `fact.metadata` or recognizable domain keywords against known pattern schemas.
  3. **Tier 3**: Wrap any live paraphrased `playbook-global` fact as a clean `CrossDealPattern` card so the Right Pane always renders cleanly.

### C. `reflect` — Agentic Reasoning Over Accumulated History

- **Endpoint**: `POST /v1/default/banks/{bankId}/reflect` with `{ query, budget: 'mid', context }` (15s timeout).
- **Role**: While `recall` returns atomic facts and patterns, `reflect` asks Hindsight to reason across the memory bank to synthesize strategic guidance (e.g., which open objection is gating close, how the buyer persona prefers communication, and which cross-deal tactic applies).
- **Stage Integrity**: At full deal history (`stageCallLimit === undefined || >= totalCalls`), DealMemory invokes live Hindsight `reflect` directly against `playbook-global` / `deal-<id>`. At scoped earlier stages (`Call 1` or `Call 5`), DealMemory synthesizes reflection strictly from the stage-filtered facts so future calls cannot contaminate the stage demonstration.

---

## 4. The Interaction 1 → 5 → 20 Learning Curve

| Stage | Active Hindsight Scope | What DealMemory Knows | Observable Copilot Output |
| :--- | :--- | :--- | :--- |
| **Interaction 1 (Cold Start)** | `deal-<id>` (`callNumber <= 1`), `playbook-global` disabled | Only Call 1 discovery context (e.g., Devon Brooks's ledger reconciliation bottleneck and initial tier range). | Produces a focused, accurate discovery follow-up/brief without fabricating stakeholder stances or future objections. |
| **Interaction 5 (Account Memory)** | `deal-<id>` (`callNumber <= 5`), `playbook-global` disabled | Calls 1–5 for the prospect: CFO Maya Lin's Q3 budget freeze & 12-month ROI payback requirement, 2-phase ramp mitigation, and CISO Tariq Hassan's closed SOC2 review. | Tailors strategy specifically to each named stakeholder, acknowledges closed vs. mitigated objections, and advances the real next step. |
| **Interaction 20 (Cross-Deal Mastery)** | Full `deal-<id>` + `playbook-global` (`recall` + `reflect`) | Complete account history **plus** anonymized win patterns learned across prior deals in Fintech, Enterprise Payments, and Healthcare SaaS. | Combines account-specific open blockers (e.g., MSA indemnity or multi-entity SLA cap) with statistically proven cross-deal plays (*"75% faster InfoSec close"*, *"2.1x enterprise close rate"*). |

---

## 5. Live vs. Fallback Transparency

DealMemory is engineered to never silently misrepresent fallback behavior as live API execution:

- **Unified Disk-Backed Fallback (`lib/store.ts`)**: Every call, objection transition, and playbook pattern persists atomically to `${DEALMEMORY_DATA_DIR}/dealmemory.json` (`schemaVersion: 1`), and `lib/hindsight.ts` serves fallback `recall`/`reflect` directly from that single store (omitting `rawTranscript`) whenever Hindsight Cloud is unconfigured or unreachable—with failed live retains queued as `pending_live` for `POST /api/sync` or bounded pre-recall reconciliation.
- **Explicit Telemetry**: Every `/api/health`, `/api/seed`, `/api/calls`, `/api/sync`, and `/api/copilot` response returns `hindsightMode: 'live' | 'fallback' | 'bypassed'`, `groqMode: 'live' | 'fallback'`, `modelUsed`, `latencyMs`, per-item `syncStatus` (`synced_live` | `pending_live` | `fallback_only`), and `warnings`.
- **UI Badges**: The Top Bar and Copilot output header visibly display whether Hindsight and Groq ran in **Live** or **Fallback** mode, and the Right Pane (**Hindsight Recall Inspector**) displays the exact recalled facts, cross-deal patterns, and reflection text powering each response.
