# Design Documents Sitemap

Registry of architecture concepts briefs and technical design specifications in `docs/designs/` for **DealMemory**.

## Design Registry

| Document | Type | Date | Author | Components | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| [DealMemory Local-First Working Prototype (Concepts Brief)](./dealmemory-local-first-working-prototype.md) | Concepts Brief | 2026-12-17 | TheLeonPlayzYT | `types/deal.ts`, `lib/store.ts`, `lib/hindsight.ts`, `lib/groq.ts`, `app/api/*`, `components/*` | Scopes turning DealMemory from a volatile 3-account in-memory demo into a local-first working prototype with atomic disk persistence, custom deals alongside seeded examples, two-step transcript extraction, hardened playbook anonymization, and `open -> mitigated -> closed` objection resolution. |
| [DealMemory Local-First Working Prototype (Design Spec)](./dealmemory-local-first-working-prototype-design.md) | Technical Design | 2026-12-17 | TheLeonPlayzYT | `.gitignore`, `.env.local.example`, `types/deal.ts`, `data/seed.ts`, `lib/{format,anonymize,store,hindsight,groq}.ts`, `app/api/{accounts,calls,copilot,health,seed,sync}/*`, `app/page.tsx`, `components/{TopBar,AccountModal,DealTimelinePane,CopilotPane,RecallInspectorPane}.tsx`, `tests/api-e2e.mjs`, `README.md` & package `README.md` contracts | Full architectural specification detailing the single-file `schemaVersion: 1` atomic JSON store (`DEALMEMORY_DATA_DIR/dealmemory.json`), scoped example resets (`origin: 'example' \| 'user'`), hybrid Hindsight outbox reconciliation (`synced_live` \| `pending_live` \| `fallback_only`), custom account creation and soft archiving, bounded 35k-char `POST /api/calls/extract` review flow, hardened PII scrubbing in `lib/anonymize.ts`, bidirectional objection transitions (`open <-> mitigated <-> closed`), 0-call Copilot cold starts, and 3-pane UI updates. |

## Related Documentation

- [Project README](../../README.md) — System overview, subdirectory contracts, setup, and API reference.
- [Hindsight Memory Explanation](../HINDSIGHT_MEMORY_EXPLANATION.md) — Dual-bank (`deal-<id>` and `playbook-global`) memory architecture and `retain` / `recall` / `reflect` mechanics.
- [Demo Walkthrough Script](../DEMO_WALKTHROUGH_SCRIPT.md) — 60-second pitch and 3-minute live demo script.
- [Verification Report](../VERIFICATION_REPORT.md) — End-to-end verification results against the running Next.js server.
