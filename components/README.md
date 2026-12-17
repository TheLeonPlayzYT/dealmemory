# Components

## Overview

Client-side React UI components for the DealMemory 3-pane local-first workspace: `TopBar`, `AccountModal`, `DealTimelinePane`, `CopilotPane`, and `RecallInspectorPane`.

## Interface

- `AccountModal` (`[AccountModal.tsx:AccountModal]`): Native `<dialog>` modal (`showModal()`) for creating custom `origin: 'user'` deals via `POST /api/accounts`.
- `TopBar` (`[TopBar.tsx:TopBar]`): Displays telemetry badges (`Hindsight`, `Groq`, `Examples` status), conditional `Example Replay: Call 1 / 5 / 20` presets for example accounts vs. `All Logged Calls` + `Include Playbook` badge for user deals, **Sync Pending (N)** button (`POST /api/sync`), and **Reset Example Deals** button.
- `DealTimelinePane` (`[DealTimelinePane.tsx:DealTimelinePane]`): Grouped **Your Deals** + **Example Deals** switcher, archived deal filter/toggle, **New Deal** and **Archive/Restore** controls, inline `open` / `mitigated` / `closed` objection transition buttons (`PATCH`), two-tab call ingestion (**Structured Review** + **Paste Transcript** via `POST /api/calls/extract`), and per-call sync badges (`Synced` / `Pending Sync` / `Local Only`).
- `CopilotPane` (`[CopilotPane.tsx:CopilotPane]`): Task & memory toggles, user-deal **Include Cross-Deal Playbook** toggle, dynamic industry/objection quick prompts, `telemetry.warnings` banners, clipboard error feedback, and stale-output **"Regenerate"** banner.
- `RecallInspectorPane` (`[RecallInspectorPane.tsx:RecallInspectorPane]`): Inspects `reflectionSummary`, `recalledAccountFacts`, and `crossDealPatterns` with distinct empty/bypassed states for `hindsightMode: 'bypassed'`, `0`-call cold starts, and excluded playbooks.

## Invariants

- `[DealTimelinePane.tsx]`: Stage locking (`Future (locked)`) applies strictly to `origin === 'example'` accounts when `stageCallLimit < 20` (`effectiveStageLimit = isUserDeal || stageCallLimit >= 20 ? Infinity : stageCallLimit`); `promoteToPlaybook` defaults to `false` for new/extracted drafts.
- `[CopilotPane.tsx]`: Uses `buildQuickPrompts(account)` dynamically without falling back to `finledger` prompts on custom deals.
- `[RecallInspectorPane.tsx]`: Treats `hindsightMode === 'bypassed'` or `!memoryEnabled` as bypassed execution, and shows user-tailored guidance when `isUserDeal` has 0 logged calls.

## Side Effects

- `AccountModal.tsx`: Sends `POST /api/accounts`.
- `DealTimelinePane.tsx`: Sends `POST /api/calls/extract`, `POST /api/calls`, and `PATCH /api/accounts/[id]/objections/[objectionId]`.
- `CopilotPane.tsx`: Writes output to `navigator.clipboard` with error feedback.

## Verification

- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
