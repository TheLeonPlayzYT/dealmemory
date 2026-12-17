# types

## Overview

Shared TypeScript domain types and API contract interfaces for deal intelligence, provenance tracking, sync status, stakeholder tracking, objection lifecycle transitions, transcript extraction, cross-deal patterns, memory recall, and copilot request/response payloads. All exports reside in [`deal.ts`](./deal.ts).

## Interface

- [`deal.ts`](./deal.ts)
  - `AccountId` (`types/deal.ts:AccountId`): Widened string type (`string`) supporting both seeded example accounts and user-created custom deals.
  - `SEEDED_ACCOUNT_IDS` (`types/deal.ts:SEEDED_ACCOUNT_IDS`): Readonly tuple `['finledger', 'paypulse', 'healthgrid'] as const`.
  - `SeededAccountId` (`types/deal.ts:SeededAccountId`): Union type derived from `SEEDED_ACCOUNT_IDS`.
  - `DealOrigin` (`types/deal.ts:DealOrigin`): Union type `'example' | 'user'`.
  - `SyncStatus` (`types/deal.ts:SyncStatus`): Union type `'synced_live' | 'pending_live' | 'fallback_only'`.
  - `ObjectionStatus` (`types/deal.ts:ObjectionStatus`): Union type `'open' | 'mitigated' | 'closed'`.
  - `MemoryMode` (`types/deal.ts:MemoryMode`): Union type `'live' | 'fallback'`.
  - `CopilotTelemetryMode` (`types/deal.ts:CopilotTelemetryMode`): Union type `MemoryMode | 'bypassed'`.
  - `Stakeholder` (`types/deal.ts:Stakeholder`): Interface with `id`, `name`, `role`, `stance` (`'champion' | 'neutral' | 'skeptic' | 'blocker'`), `priorities` (`string[]`), and `communicationPreference`.
  - `ObjectionTransition` (`types/deal.ts:ObjectionTransition`): Interface with `fromStatus`, `toStatus`, optional `callNumber`, `tacticUsed`, and `updatedAt`.
  - `DealObjection` (`types/deal.ts:DealObjection`): Interface with `id`, `category`, `title`, `detail`, `raisedBy`, `raisedInCallNumber`, `status` (`ObjectionStatus`), and optional `resolutionTactic`, `mitigatedInCallNumber`, `closedInCallNumber`, `updatedAt`, `statusHistory`, `syncStatus`, `lastSyncError`.
  - `CallNote` (`types/deal.ts:CallNote`): Interface with `id`, `accountId`, `callNumber`, `date`, `title`, `stakeholderName`, `stakeholderRole`, `summary`, `outcome`, `nextStep`, and optional `pricingDiscussed`, `objectionRaised`, `objectionCategory`, `tacticUsed`, `retainedToHindsight`, `syncStatus`, `lastSyncError`, `clientRequestId`, `rawTranscript`.
  - `DealAccount` (`types/deal.ts:DealAccount`): Interface with `id`, `name`, `industry`, `stage`, `dealValueArr`, `targetCloseQuarter`, `summary`, `origin` (`DealOrigin`), optional `archived`, `createdAt`, `updatedAt`, `stakeholders`, `objections`, and `calls`.
  - `CrossDealPattern` (`types/deal.ts:CrossDealPattern`): Interface with `id`, `industry`, `persona`, `objection`, `tactic`, `outcome`, and optional `confidenceLabel`, `sourceDealCount`, `origin`, `sourceAccountOrigin`, `syncStatus`, `lastSyncError`.
  - `RecalledFact` (`types/deal.ts:RecalledFact`): Interface with `id`, `text`, `bankId`, and optional `score`, `timestamp`, `context`, `metadata`.
  - `ExtractedCallDraft`, `ExtractCallRequest`, `ExtractCallResponse` (`types/deal.ts`): Request/response contracts for `POST /api/calls/extract`.
  - `SyncResponse` (`types/deal.ts:SyncResponse`): Response contract for `POST /api/sync`.
  - `CopilotRequest`, `CopilotResponse` (`types/deal.ts`): Request/response contracts for `POST /api/copilot`, including `includePlaybook?` and telemetry (`hindsightMode: CopilotTelemetryMode`, `requestId`, `pendingSyncCount`, `warnings`).
- Subdirectories: None.

## Invariants

- None (compile-time TypeScript type and interface definitions only; no executable runtime invariants).

## Side Effects

- None.

## Verification

- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
