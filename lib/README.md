# Core Libraries (`lib`)

## Overview
The `lib` package provides the core runtime services for DealMemory: shared formatting and slug validation (`format.ts`), hardened playbook PII scrubbing (`anonymize.ts`), an atomic disk-backed deal/pattern store (`store.ts`), a Hindsight memory API client with unified store-backed fallback and outbox sync (`hindsight.ts`), and a Groq LLM copilot generator & transcript extractor with deterministic fallbacks (`groq.ts`).

## Interface

### `lib/format.ts` — Shared Formatting & Slug Validation
- `ACCOUNT_SLUG_REGEX`, `VALID_OBJECTION_CATEGORIES`, `CATEGORY_LABELS`
- `isValidAccountSlug(id: string): boolean`
- `slugifyAccountId(name: string, existingIds: Iterable<string>): string`
- `toIsoTimestamp(dateStr?: string): string`
- `formatCallContent(account: DealAccount, call: CallNote): string`
- `formatObjectionStatusContent(account: DealAccount, objection: DealObjection, transition: ObjectionTransition): string`
- `parsePlainJsonObject(request: Request)`

### `lib/anonymize.ts` — Hardened Playbook PII Scrubbing
- `AnonymizationResult`: `{ redactedText, redactionsApplied, redactionCategories }`
- `extractSpeakersFromText(text: string): Array<{ name: string; role?: string }>`
- `anonymizeForPlaybook(text, account, stakeholderName, stakeholderRole, extraSpeakers?): AnonymizationResult`

### `lib/store.ts` — Atomic Single-File Disk Persistence (`schemaVersion: 1`)
- `STORE_SCHEMA_VERSION = 1`, `getDataDir()`, `getStoreFilePath()`, `withStoreLock(fn)`
- `getStoreState()`, `getAccounts(options?)`, `getAccount(id)`, `getPatterns()`
- `createUserAccount(input)`, `setAccountArchived(accountId, archived)`
- `addCallNote(input)`, `updateCallSyncResult(accountId, callId, result)`
- `updateObjectionStatus(accountId, objectionId, input)`, `updateObjectionSyncResult(accountId, objectionId, result)`
- `addPattern(pattern)`, `updatePatternSyncResult(patternId, result)`
- `resetExampleData(scope)`, `markSeeded(mode, stageCallLimit?)`
- `listPendingSyncItems(accountId?)`, `getStorageDiagnostics()`

### `lib/hindsight.ts` — Hindsight Client, Store-Backed Fallback & Outbox Sync
- `PLAYBOOK_BANK_ID`, `accountBankId(accountId)`, `getHindsightConfig()`, `isHindsightConfigured()`, `getHindsightTelemetry()`
- `ensureBank(bankId, timeoutMs?)`, `retain(bankId, items, options?)`, `recall(bankId, query, options?)`, `reflect(bankId, query, options?)`
- `resetHindsightDemoMemory(bankIds)`, `retainPlaybookPattern(pattern, options?)`, `retainCallNote(account, call, options?)`, `retainObjectionStatus(account, objection, transition, options?)`
- `syncPendingItems(options?)`, `parsePatternsFromRecall(facts)`

### `lib/groq.ts` — Groq Copilot & Raw Transcript Extraction
- `GROQ_PRIMARY_MODEL`, `GROQ_FALLBACK_MODEL`, `isGroqConfigured()`, `getGroqTelemetry()`, `sanitizeModelOutput(raw)`
- `generateDealCopilotResponse(input)`
- `extractCallFromRawText({ account, rawText })`

## Invariants
- `[store.ts:withStoreLock]`: Serializes all store mutations through an async mutex and persists via temp-file write + `EPERM`/`EBUSY`-retried `rename` to `${DEALMEMORY_DATA_DIR}/dealmemory.json`. Corrupt files are quarantined to `dealmemory.json.corrupt.<timestamp>`.
- `[store.ts:resetExampleData]`: When `scope === 'examples'`, preserves all `origin === 'user'` accounts and `origin === 'user'` patterns untouched.
- `[anonymize.ts:anonymizeForPlaybook]`: Scrubs emails, URLs/domains, phone numbers, `\b`-bounded company names and corporate-suffix-stripped stems, `account.id`, stakeholder names, and detected speaker labels while guarding common English words unless matched as full names or speaker prefixes.
- `[hindsight.ts]`: Queries fallback `recall`/`reflect` directly from `lib/store.ts` (never persisting a second fallback database and omitting `rawTranscript`).
- `[groq.ts:extractCallFromRawText]`: Enforces `1 <= rawText.trim().length <= 35000` and falls back to `buildHeuristicDraft` when Groq is unconfigured or returns invalid JSON.

## Side Effects
- `[store.ts]`: Reads/writes `${DEALMEMORY_DATA_DIR}/dealmemory.json` (default `.data/dealmemory.json`).
- `[hindsight.ts]`: Outbound HTTP requests to `{HINDSIGHT_BASE_URL}/v1/default/banks/*` and updates `syncStatus` in `lib/store.ts` during `syncPendingItems`.
- `[groq.ts]`: Outbound HTTP `POST` requests to Groq Chat Completions API.

## Verification
- Run: `npx tsc --noEmit && npm run build && node tests/api-e2e.mjs`
