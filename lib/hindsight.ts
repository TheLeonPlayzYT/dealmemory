import { SEED_PATTERNS } from '@/data/seed';
import {
  formatCallContent,
  formatObjectionStatusContent,
  toIsoTimestamp,
} from '@/lib/format';
import {
  getAccount,
  getPatterns,
  listPendingSyncItems,
  updateCallSyncResult,
  updateObjectionSyncResult,
  updatePatternSyncResult,
} from '@/lib/store';
import type {
  CallNote,
  CrossDealPattern,
  DealAccount,
  DealObjection,
  MemoryMode,
  ObjectionTransition,
  RecalledFact,
  SyncResponse,
} from '@/types/deal';

export const PLAYBOOK_BANK_ID = 'playbook-global';

export function accountBankId(accountId: string): string {
  return `deal-${accountId}`;
}

export interface HindsightConfig {
  apiKey: string;
  baseUrl: string;
  configured: boolean;
}

export interface RetainItem {
  content: string;
  context?: string;
  timestamp?: string;
  documentId?: string;
  metadata?: Record<string, unknown>;
}

interface FallbackEntry {
  id: string;
  documentId?: string;
  content: string;
  context?: string;
  timestamp?: string;
  metadata?: Record<string, unknown>;
}

declare global {
  var __dealMemoryHindsightMode: MemoryMode | undefined;
  var __dealMemoryHindsightError: string | null | undefined;
}

function recordHindsightTelemetry(mode: MemoryMode, error?: string | null): void {
  globalThis.__dealMemoryHindsightMode = mode;
  if (error) {
    globalThis.__dealMemoryHindsightError = error;
  } else if (mode === 'live') {
    globalThis.__dealMemoryHindsightError = null;
  }
}

export function getHindsightTelemetry(): {
  mode: MemoryMode;
  lastError: string | null;
} {
  const configured = isHindsightConfigured();
  if (!configured) {
    return {
      mode: 'fallback',
      lastError: globalThis.__dealMemoryHindsightError ?? null,
    };
  }
  return {
    mode: globalThis.__dealMemoryHindsightMode ?? 'live',
    lastError: globalThis.__dealMemoryHindsightError ?? null,
  };
}

export function getHindsightConfig(): HindsightConfig {
  const rawKey = process.env.HINDSIGHT_API_KEY?.trim() ?? '';
  const baseUrl =
    process.env.HINDSIGHT_BASE_URL?.trim().replace(/\/+$/, '') ||
    'https://api.hindsight.vectorize.io';

  const isPlaceholder =
    rawKey.length === 0 ||
    rawKey.startsWith('hsk_your_') ||
    rawKey.includes('your_hindsight_api_key');

  return {
    apiKey: rawKey,
    baseUrl,
    configured: !isPlaceholder,
  };
}

export function isHindsightConfigured(): boolean {
  return getHindsightConfig().configured;
}

function serializeMetadata(
  metadata?: Record<string, unknown>
): Record<string, string> | undefined {
  if (!metadata) return undefined;
  const serialized: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (value === undefined || value === null) continue;
    serialized[key] =
      typeof value === 'string'
        ? value
        : typeof value === 'number' || typeof value === 'boolean'
          ? String(value)
          : JSON.stringify(value);
  }
  return Object.keys(serialized).length > 0 ? serialized : undefined;
}

function buildHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
}

function tokenizeQuery(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((token) => token.length >= 2)
    )
  );
}

function buildEntriesFromStore(bankId: string): FallbackEntry[] {
  if (bankId === PLAYBOOK_BANK_ID) {
    const patterns = getPatterns();
    return patterns.map((pattern) => ({
      id: pattern.id,
      documentId: pattern.id,
      content: [
        `[CROSS_DEAL_PATTERN] industry=${pattern.industry}`,
        `persona=${pattern.persona}`,
        `objection=${pattern.objection}`,
        `tactic=${pattern.tactic}`,
        `outcome=${pattern.outcome}`,
        `deals=${pattern.sourceDealCount ?? 1}`,
      ].join(' | '),
      context: 'cross_deal_pattern',
      timestamp: new Date().toISOString(),
      metadata: {
        type: 'cross_deal_pattern',
        ...pattern,
      },
    }));
  }

  if (!bankId.startsWith('deal-')) {
    return [];
  }

  const accountId = bankId.slice('deal-'.length);
  const account = getAccount(accountId);
  if (!account) {
    return [];
  }

  const entries: FallbackEntry[] = [];

  for (const call of account.calls) {
    const docId = `${bankId}-call-${
      account.origin === 'example' && call.callNumber <= 6
        ? call.callNumber
        : call.id
    }`;

    // Deliberately exclude rawTranscript to keep fallback recall focused on structured digests
    entries.push({
      id: docId,
      documentId: docId,
      content: formatCallContent(account, call),
      context: `callNumber:${call.callNumber}`,
      timestamp: toIsoTimestamp(call.date),
      metadata: {
        accountId: account.id,
        callNumber: call.callNumber,
      },
    });
  }

  for (const objection of account.objections) {
    if (!objection.statusHistory || objection.statusHistory.length === 0) {
      continue;
    }
    objection.statusHistory.forEach((transition, idx) => {
      const docId = `${bankId}-obj-${objection.id}-${idx + 1}`;
      const refCallNum =
        transition.callNumber ??
        (account.calls.length > 0
          ? account.calls.length
          : objection.raisedInCallNumber);
      entries.push({
        id: docId,
        documentId: docId,
        content: formatObjectionStatusContent(account, objection, transition),
        context:
          transition.callNumber !== undefined
            ? `callNumber:${transition.callNumber}`
            : `objectionStatus:${transition.toStatus}`,
        timestamp: transition.updatedAt,
        metadata: {
          accountId: account.id,
          objectionId: objection.id,
          type: 'objection_status',
          status: transition.toStatus,
          callNumber: refCallNum,
        },
      });
    });
  }

  return entries;
}

function scoreFallbackRecall(
  bankId: string,
  query: string,
  limit = 8
): RecalledFact[] {
  const entries = buildEntriesFromStore(bankId);
  if (entries.length === 0) return [];

  const tokens = tokenizeQuery(query);

  const scored = entries.map((entry, idx) => {
    const haystack = `${entry.content} ${entry.context ?? ''} ${JSON.stringify(
      entry.metadata ?? {}
    )}`.toLowerCase();

    let hits = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) {
        hits += 1;
      }
    }

    const tokenRatio = tokens.length > 0 ? hits / tokens.length : 0.25;
    const recencyBoost = ((idx + 1) / Math.max(entries.length, 1)) * 0.15;
    const score = Number(
      Math.min(0.99, 0.2 + tokenRatio * 0.65 + recencyBoost).toFixed(3)
    );

    return {
      entry,
      hits,
      score,
      idx,
    };
  });

  scored.sort((a, b) => {
    if (b.hits !== a.hits) return b.hits - a.hits;
    if (b.score !== a.score) return b.score - a.score;
    return b.idx - a.idx;
  });

  return scored.slice(0, limit).map(({ entry, score }) => ({
    id: entry.documentId || entry.id,
    text: entry.content,
    bankId,
    score,
    timestamp: entry.timestamp,
    context: entry.context,
    metadata: entry.metadata,
  }));
}

function synthesizeFallbackReflection(
  bankId: string,
  query: string,
  facts: RecalledFact[]
): string {
  if (facts.length === 0) {
    return `No retained memories found in ${bankId} for "${query}".`;
  }
  const topSnippets = facts
    .slice(0, 3)
    .map(
      (f, i) =>
        `${i + 1}. ${f.text.slice(0, 220)}${f.text.length > 220 ? '...' : ''}`
    )
    .join('\n');
  return `Synthesized from ${facts.length} retained memories in ${bankId}:\n${topSnippets}`;
}

export async function ensureBank(
  bankId: string,
  timeoutMs = 12000
): Promise<{ ok: boolean; warning?: string }> {
  const config = getHindsightConfig();
  if (!config.configured) {
    return { ok: true };
  }

  try {
    const res = await fetch(
      `${config.baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}`,
      {
        method: 'PUT',
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({ name: bankId }),
        signal: AbortSignal.timeout(timeoutMs),
      }
    );

    if (res.ok || res.status === 204 || res.status === 409) {
      return { ok: true };
    }

    const detail = await res.text().catch(() => '');
    return {
      ok: false,
      warning: `Hindsight ensureBank(${bankId}) returned ${res.status}: ${detail.slice(0, 160)}`,
    };
  } catch (err) {
    return {
      ok: false,
      warning: `Hindsight ensureBank(${bankId}) error: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}

export async function retain(
  bankId: string,
  items: RetainItem[],
  options?: { timeoutMs?: number; skipEnsureBank?: boolean }
): Promise<{
  ok: boolean;
  mode: MemoryMode;
  retainedCount: number;
  warning?: string;
}> {
  const config = getHindsightConfig();
  if (!config.configured) {
    recordHindsightTelemetry('fallback');
    return {
      ok: true,
      mode: 'fallback',
      retainedCount: items.length,
    };
  }

  if (items.length === 0) {
    recordHindsightTelemetry('live');
    return {
      ok: true,
      mode: 'live',
      retainedCount: 0,
    };
  }

  const timeoutMs = options?.timeoutMs ?? 30000;
  const ensureResult = options?.skipEnsureBank
    ? { ok: true as const, warning: undefined as string | undefined }
    : await ensureBank(bankId, Math.min(timeoutMs, 12000));

  try {
    const res = await fetch(
      `${config.baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories`,
      {
        method: 'POST',
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          items: items.map((item) => ({
            content: item.content,
            context: item.context,
            timestamp: item.timestamp,
            document_id: item.documentId,
            metadata: serializeMetadata(item.metadata),
          })),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      }
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      const parts = [
        ensureResult.warning,
        `Hindsight retain(${bankId}) returned ${res.status}: ${detail.slice(0, 180)}`,
      ].filter(Boolean);
      const warning = parts.join(' | ');
      recordHindsightTelemetry('fallback', warning);
      return {
        ok: true,
        mode: 'fallback',
        retainedCount: items.length,
        warning,
      };
    }

    recordHindsightTelemetry('live');
    return {
      ok: true,
      mode: 'live',
      retainedCount: items.length,
      ...(ensureResult.warning ? { warning: ensureResult.warning } : {}),
    };
  } catch (err) {
    const parts = [
      ensureResult.warning,
      `Hindsight retain(${bankId}) failed (${
        err instanceof Error ? err.message : String(err)
      }); kept in local store.`,
    ].filter(Boolean);
    const warning = parts.join(' | ');
    recordHindsightTelemetry('fallback', warning);
    return {
      ok: true,
      mode: 'fallback',
      retainedCount: items.length,
      warning,
    };
  }
}

function cleanRecalledFactText(text: string): string {
  // Strip trailing Hindsight Cloud temporal/entity annotations while leaving structured fields intact
  let cleaned = text.trim();
  const suffixRe = /\s*\|\s*(?:When|Involving|Context):\s*[^|]*$/i;
  while (suffixRe.test(cleaned)) {
    cleaned = cleaned.replace(suffixRe, '').trim();
  }
  return cleaned;
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function deduplicateRecalledFacts(facts: RecalledFact[]): RecalledFact[] {
  const kept: Array<{ fact: RecalledFact; norm: string; tokens: string[] }> = [];

  // Prefer higher-scored facts first (preserving original order on ties)
  const ordered = facts
    .map((fact, idx) => ({ fact, idx }))
    .sort((a, b) => {
      const scoreDiff = (b.fact.score ?? -1) - (a.fact.score ?? -1);
      if (scoreDiff !== 0) return scoreDiff;
      return a.idx - b.idx;
    });

  for (const { fact } of ordered) {
    const norm = fact.text
      .toLowerCase()
      .replace(/\[call\s*#\d+\]/gi, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!norm) continue;
    const tokens = tokenizeQuery(norm);

    const existingIdx = kept.findIndex((entry) => {
      if (entry.norm === norm) return true;
      return jaccardSimilarity(entry.tokens, tokens) >= 0.78;
    });

    if (existingIdx === -1) {
      kept.push({ fact, norm, tokens });
    } else if (
      fact.text.length > kept[existingIdx].fact.text.length &&
      (fact.score ?? 0) >= (kept[existingIdx].fact.score ?? 0)
    ) {
      kept[existingIdx] = { fact, norm, tokens };
    }
  }

  return kept.map((entry) => entry.fact);
}

export async function recall(
  bankId: string,
  query: string,
  options?: {
    limit?: number;
    budget?: 'low' | 'mid' | 'high';
    maxTokens?: number;
  }
): Promise<{
  results: RecalledFact[];
  mode: MemoryMode;
  warning?: string;
}> {
  const limit = options?.limit ?? 8;
  const config = getHindsightConfig();

  if (!config.configured) {
    recordHindsightTelemetry('fallback');
    return {
      results: scoreFallbackRecall(bankId, query, limit),
      mode: 'fallback',
    };
  }

  try {
    const res = await fetch(
      `${config.baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories/recall`,
      {
        method: 'POST',
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          query,
          max_tokens: options?.maxTokens ?? 1500,
          budget: options?.budget ?? 'mid',
        }),
        signal: AbortSignal.timeout(12000),
      }
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      const warning = `Hindsight recall(${bankId}) returned ${res.status}: ${detail.slice(0, 180)}`;
      recordHindsightTelemetry('fallback', warning);
      return {
        results: scoreFallbackRecall(bankId, query, limit),
        mode: 'fallback',
        warning,
      };
    }

    const data = (await res.json()) as Record<string, unknown>;
    const rawList = Array.isArray(data.results)
      ? data.results
      : Array.isArray(data.memories)
        ? data.memories
        : Array.isArray(data.items)
          ? data.items
          : [];

    const mappedRaw: RecalledFact[] = rawList
      .map((entry, idx): RecalledFact | null => {
        if (!entry || typeof entry !== 'object') return null;
        const record = entry as Record<string, unknown>;
        const rawText = String(
          record.text ?? record.content ?? record.fact ?? ''
        ).trim();
        const text = rawText.includes('[CROSS_DEAL_PATTERN]')
          ? rawText
          : cleanRecalledFactText(rawText);
        if (!text) return null;

        const metadata =
          record.metadata && typeof record.metadata === 'object'
            ? (record.metadata as Record<string, unknown>)
            : undefined;

        return {
          id: String(record.id ?? record.document_id ?? `${bankId}-${idx}`),
          text,
          bankId,
          score: typeof record.score === 'number' ? record.score : undefined,
          timestamp:
            typeof record.timestamp === 'string'
              ? record.timestamp
              : typeof record.occurred_start === 'string'
                ? record.occurred_start
                : typeof record.created_at === 'string'
                  ? record.created_at
                  : undefined,
          context:
            typeof record.context === 'string' ? record.context : undefined,
          metadata,
        };
      })
      .filter((item): item is RecalledFact => item !== null);

    const mapped = deduplicateRecalledFacts(mappedRaw).slice(0, limit);

    recordHindsightTelemetry('live');
    return {
      results: mapped,
      mode: 'live',
    };
  } catch (err) {
    const warning = `Hindsight recall(${bankId}) failed (${
      err instanceof Error ? err.message : String(err)
    }); used local fallback.`;
    recordHindsightTelemetry('fallback', warning);
    return {
      results: scoreFallbackRecall(bankId, query, limit),
      mode: 'fallback',
      warning,
    };
  }
}

export async function reflect(
  bankId: string,
  query: string,
  options?: {
    context?: string;
    budget?: 'low' | 'mid' | 'high';
  }
): Promise<{
  text: string;
  mode: MemoryMode;
  warning?: string;
}> {
  const config = getHindsightConfig();

  if (!config.configured) {
    recordHindsightTelemetry('fallback');
    const facts = scoreFallbackRecall(bankId, query, 5);
    return {
      text: synthesizeFallbackReflection(bankId, query, facts),
      mode: 'fallback',
    };
  }

  try {
    const res = await fetch(
      `${config.baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/reflect`,
      {
        method: 'POST',
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          query,
          budget: options?.budget ?? 'mid',
          context: options?.context,
        }),
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      const warning = `Hindsight reflect(${bankId}) returned ${res.status}: ${detail.slice(0, 180)}`;
      recordHindsightTelemetry('fallback', warning);
      const facts = scoreFallbackRecall(bankId, query, 5);
      return {
        text: synthesizeFallbackReflection(bankId, query, facts),
        mode: 'fallback',
        warning,
      };
    }

    const data = (await res.json()) as Record<string, unknown>;
    const text = String(
      data.text ?? data.answer ?? data.reflection ?? data.message ?? ''
    ).trim();

    if (!text) {
      const warning = `Hindsight reflect(${bankId}) returned empty text; synthesized fallback reflection.`;
      recordHindsightTelemetry('fallback', warning);
      const facts = scoreFallbackRecall(bankId, query, 5);
      return {
        text: synthesizeFallbackReflection(bankId, query, facts),
        mode: 'fallback',
        warning,
      };
    }

    recordHindsightTelemetry('live');
    return {
      text,
      mode: 'live',
    };
  } catch (err) {
    const warning = `Hindsight reflect(${bankId}) failed (${
      err instanceof Error ? err.message : String(err)
    }); synthesized fallback reflection.`;
    recordHindsightTelemetry('fallback', warning);
    const facts = scoreFallbackRecall(bankId, query, 5);
    return {
      text: synthesizeFallbackReflection(bankId, query, facts),
      mode: 'fallback',
      warning,
    };
  }
}

export async function resetHindsightDemoMemory(
  bankIds: string[]
): Promise<{
  ok: boolean;
  mode: MemoryMode;
  warnings: string[];
}> {
  const config = getHindsightConfig();
  if (!config.configured) {
    recordHindsightTelemetry('fallback');
    return { ok: true, mode: 'fallback', warnings: [] };
  }

  const warnings: string[] = [];
  let hadLiveError = false;

  const results = await Promise.all(
    bankIds.map(async (bankId) => {
      const bankWarnings: string[] = [];
      let bankError = false;

      try {
        const delRes = await fetch(
          `${config.baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}`,
          {
            method: 'DELETE',
            headers: buildHeaders(config.apiKey),
            signal: AbortSignal.timeout(12000),
          }
        );

        if (!delRes.ok && delRes.status !== 404 && delRes.status !== 405) {
          const detail = await delRes.text().catch(() => '');
          bankError = true;
          bankWarnings.push(
            `Hindsight delete(${bankId}) returned ${delRes.status}: ${detail.slice(0, 140)}`
          );
        }
      } catch (err) {
        bankError = true;
        bankWarnings.push(
          `Hindsight delete(${bankId}) error: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }

      const ensured = await ensureBank(bankId);
      if (!ensured.ok && ensured.warning) {
        bankError = true;
        bankWarnings.push(ensured.warning);
      }

      return { bankError, bankWarnings };
    })
  );

  for (const res of results) {
    if (res.bankError) hadLiveError = true;
    warnings.push(...res.bankWarnings);
  }

  const mode: MemoryMode = hadLiveError ? 'fallback' : 'live';
  recordHindsightTelemetry(mode, warnings[0] ?? null);

  return {
    ok: true,
    mode,
    warnings,
  };
}

export function buildPlaybookRetainItem(pattern: CrossDealPattern): RetainItem {
  const content = [
    `[CROSS_DEAL_PATTERN] industry=${pattern.industry}`,
    `persona=${pattern.persona}`,
    `objection=${pattern.objection}`,
    `tactic=${pattern.tactic}`,
    `outcome=${pattern.outcome}`,
    `deals=${pattern.sourceDealCount ?? 1}`,
  ].join(' | ');

  return {
    content,
    context: 'cross_deal_pattern',
    timestamp: new Date().toISOString(),
    documentId: pattern.id,
    metadata: {
      type: 'cross_deal_pattern',
      ...pattern,
    },
  };
}

export async function retainPlaybookPattern(
  pattern: CrossDealPattern,
  options?: { timeoutMs?: number; skipEnsureBank?: boolean }
) {
  return retain(PLAYBOOK_BANK_ID, [buildPlaybookRetainItem(pattern)], options);
}

export async function retainCallNote(
  account: DealAccount,
  call: CallNote,
  options?: { timeoutMs?: number }
) {
  const bankId = accountBankId(account.id);
  const docId =
    account.origin === 'example' && call.callNumber <= 6
      ? `${bankId}-call-${call.callNumber}`
      : `${bankId}-call-${call.id}`;

  return retain(
    bankId,
    [
      {
        content: formatCallContent(account, call),
        context: `callNumber:${call.callNumber}`,
        timestamp: toIsoTimestamp(call.date),
        documentId: docId,
        metadata: {
          accountId: account.id,
          callNumber: call.callNumber,
          callId: call.id,
        },
      },
    ],
    options
  );
}

export async function retainObjectionStatus(
  account: DealAccount,
  objection: DealObjection,
  transition: ObjectionTransition,
  options?: { timeoutMs?: number }
) {
  const bankId = accountBankId(account.id);
  const seq = objection.statusHistory?.length ?? 1;
  const docId = `${bankId}-obj-${objection.id}-${seq}`;
  const refCallNum =
    transition.callNumber ??
    (account.calls.length > 0
      ? account.calls.length
      : objection.raisedInCallNumber);

  return retain(
    bankId,
    [
      {
        content: formatObjectionStatusContent(account, objection, transition),
        context:
          transition.callNumber !== undefined
            ? `callNumber:${transition.callNumber}`
            : `objectionStatus:${transition.toStatus}`,
        timestamp: transition.updatedAt,
        documentId: docId,
        metadata: {
          accountId: account.id,
          objectionId: objection.id,
          type: 'objection_status',
          status: transition.toStatus,
          callNumber: refCallNum,
        },
      },
    ],
    options
  );
}

export async function syncPendingItems(options?: {
  accountId?: string;
  timeoutMs?: number;
}): Promise<SyncResponse> {
  const pending = listPendingSyncItems(options?.accountId);
  const warnings: string[] = [];

  if (pending.totalCount === 0) {
    return {
      ok: true,
      syncedCount: 0,
      remainingPending: 0,
      hindsightMode: isHindsightConfigured()
        ? getHindsightTelemetry().mode
        : 'fallback',
      warnings,
    };
  }

  if (!isHindsightConfigured()) {
    return {
      ok: true,
      syncedCount: 0,
      remainingPending: pending.totalCount,
      hindsightMode: 'fallback',
      warnings: [
        'HINDSIGHT_API_KEY is not configured; pending items remain stored locally.',
      ],
    };
  }

  const deadline =
    options?.timeoutMs !== undefined
      ? Date.now() + options.timeoutMs
      : undefined;
  let syncedCount = 0;
  let hadFailure = false;

  const remainingBudgetMs = (): number | undefined => {
    if (deadline === undefined) return undefined;
    return Math.max(250, deadline - Date.now());
  };

  for (const { account, call } of pending.calls) {
    if (deadline !== undefined && Date.now() >= deadline) {
      warnings.push('Pre-recall sync budget reached; remaining items queued.');
      hadFailure = true;
      break;
    }

    const res = await retainCallNote(account, call, {
      timeoutMs: remainingBudgetMs(),
    });
    if (res.mode === 'live') {
      await updateCallSyncResult(account.id, call.id, {
        syncStatus: 'synced_live',
        retainedToHindsight: true,
      });
      syncedCount += 1;
    } else {
      hadFailure = true;
      if (res.warning) warnings.push(res.warning);
      await updateCallSyncResult(account.id, call.id, {
        syncStatus: 'pending_live',
        retainedToHindsight: false,
        lastSyncError: res.warning ?? 'Sync failed',
      });
    }
  }

  for (const { account, objection } of pending.objections) {
    if (deadline !== undefined && Date.now() >= deadline) {
      warnings.push('Pre-recall sync budget reached; remaining items queued.');
      hadFailure = true;
      break;
    }

    const latestTransition: ObjectionTransition = objection.statusHistory?.[
      objection.statusHistory.length - 1
    ] ?? {
      fromStatus: objection.status,
      toStatus: objection.status,
      tacticUsed: objection.resolutionTactic,
      updatedAt: objection.updatedAt ?? new Date().toISOString(),
    };

    const res = await retainObjectionStatus(
      account,
      objection,
      latestTransition,
      { timeoutMs: remainingBudgetMs() }
    );
    if (res.mode === 'live') {
      await updateObjectionSyncResult(account.id, objection.id, {
        syncStatus: 'synced_live',
      });
      syncedCount += 1;
    } else {
      hadFailure = true;
      if (res.warning) warnings.push(res.warning);
      await updateObjectionSyncResult(account.id, objection.id, {
        syncStatus: 'pending_live',
        lastSyncError: res.warning ?? 'Sync failed',
      });
    }
  }

  for (const pattern of pending.patterns) {
    if (deadline !== undefined && Date.now() >= deadline) {
      warnings.push('Pre-recall sync budget reached; remaining items queued.');
      hadFailure = true;
      break;
    }

    const res = await retainPlaybookPattern(pattern, {
      timeoutMs: remainingBudgetMs(),
    });
    if (res.mode === 'live') {
      await updatePatternSyncResult(pattern.id, {
        syncStatus: 'synced_live',
      });
      syncedCount += 1;
    } else {
      hadFailure = true;
      if (res.warning) warnings.push(res.warning);
      await updatePatternSyncResult(pattern.id, {
        syncStatus: 'pending_live',
        lastSyncError: res.warning ?? 'Sync failed',
      });
    }
  }

  const remaining = listPendingSyncItems(options?.accountId).totalCount;
  return {
    ok: true,
    syncedCount,
    remainingPending: remaining,
    hindsightMode: hadFailure ? 'fallback' : 'live',
    warnings,
  };
}

function parsePipePattern(fact: RecalledFact): CrossDealPattern | null {
  if (!fact.text.includes('[CROSS_DEAL_PATTERN]')) return null;

  const cleaned = fact.text.replace(/^\[CROSS_DEAL_PATTERN\]\s*/i, '');
  const parts = cleaned
    .split(/\s*\|\s*(?=(?:industry|persona|objection|tactic|outcome|deals)=)/i)
    .map((p) => p.trim());
  const fields: Record<string, string> = {};

  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex > 0) {
      const key = part.slice(0, eqIndex).trim().toLowerCase();
      const val = part.slice(eqIndex + 1).trim();
      fields[key] = val;
    }
  }

  if (!fields.industry || !fields.objection || !fields.tactic) {
    return null;
  }

  const parsedDeals = fields.deals ? Number.parseInt(fields.deals, 10) : NaN;
  return {
    id: fact.id,
    industry: fields.industry,
    persona: fields.persona || 'Executive / Buyer',
    objection: fields.objection,
    tactic: fields.tactic,
    outcome: fields.outcome || 'Verified via Hindsight Recall',
    confidenceLabel:
      typeof fact.metadata?.confidenceLabel === 'string'
        ? fact.metadata.confidenceLabel
        : undefined,
    sourceDealCount: Number.isFinite(parsedDeals) ? parsedDeals : undefined,
  };
}

function matchMetadataOrKeywords(fact: RecalledFact): CrossDealPattern | null {
  const meta = fact.metadata;
  if (
    meta &&
    meta.type === 'cross_deal_pattern' &&
    typeof meta.industry === 'string' &&
    typeof meta.objection === 'string' &&
    typeof meta.tactic === 'string'
  ) {
    return {
      id: typeof meta.id === 'string' ? meta.id : fact.id,
      industry: meta.industry,
      persona:
        typeof meta.persona === 'string' ? meta.persona : 'Executive / Buyer',
      objection: meta.objection,
      tactic: meta.tactic,
      outcome:
        typeof meta.outcome === 'string'
          ? meta.outcome
          : 'Verified via Hindsight Recall',
      confidenceLabel:
        typeof meta.confidenceLabel === 'string'
          ? meta.confidenceLabel
          : undefined,
      sourceDealCount:
        typeof meta.sourceDealCount === 'number'
          ? meta.sourceDealCount
          : typeof meta.sourceDealCount === 'string' &&
              /^\d+$/.test(meta.sourceDealCount.trim())
            ? Number.parseInt(meta.sourceDealCount.trim(), 10)
            : undefined,
    };
  }

  const lower = `${fact.text} ${fact.context ?? ''}`.toLowerCase();

  if (
    (lower.includes('soc2') || lower.includes('infosec')) &&
    (lower.includes('2-page') ||
      lower.includes('architecture brief') ||
      lower.includes('bridge letter') ||
      lower.includes('75%'))
  ) {
    return SEED_PATTERNS[0];
  }

  if (
    (lower.includes('budget freeze') || lower.includes('payback')) &&
    (lower.includes('2-phase') || lower.includes('ramp') || lower.includes('80%'))
  ) {
    return SEED_PATTERNS[1];
  }

  if (
    lower.includes('multi-entity') ||
    lower.includes('quarterly true-up') ||
    lower.includes('sla penalty') ||
    lower.includes('2.1x')
  ) {
    return SEED_PATTERNS[2];
  }

  if (
    (lower.includes('hipaa') || lower.includes('baa')) &&
    (lower.includes('subprocessor') ||
      lower.includes('addendum') ||
      lower.includes('11 days'))
  ) {
    return SEED_PATTERNS[3];
  }

  if (
    (lower.includes('fhir') || lower.includes('hl7')) &&
    (lower.includes('privatelink') ||
      lower.includes('benchmark') ||
      lower.includes('phi boundary'))
  ) {
    return SEED_PATTERNS[4];
  }

  return null;
}

export function parsePatternsFromRecall(
  facts: RecalledFact[]
): CrossDealPattern[] {
  const results: CrossDealPattern[] = [];
  const seenIds = new Set<string>();
  const unmatchedFacts: RecalledFact[] = [];

  for (const fact of facts) {
    const tier1 = parsePipePattern(fact);
    if (tier1) {
      if (!seenIds.has(tier1.id)) {
        seenIds.add(tier1.id);
        results.push(tier1);
      }
      continue;
    }

    const tier2 = matchMetadataOrKeywords(fact);
    if (tier2) {
      if (!seenIds.has(tier2.id)) {
        seenIds.add(tier2.id);
        results.push(tier2);
      }
      continue;
    }

    unmatchedFacts.push(fact);
  }

  // Only emit Tier 3 fallback cards for facts that do not duplicate an already-matched pattern
  const matchedTokenSets = results.map((p) =>
    tokenizeQuery(`${p.industry} ${p.persona} ${p.objection} ${p.tactic} ${p.outcome}`)
  );

  for (const fact of unmatchedFacts) {
    if (seenIds.has(fact.id)) continue;
    const factTokens = tokenizeQuery(fact.text);
    const overlapsMatched = matchedTokenSets.some((existingTokens) => {
      if (factTokens.length === 0) return true;
      const existingSet = new Set(existingTokens);
      let hits = 0;
      for (const token of factTokens) {
        if (existingSet.has(token)) hits += 1;
      }
      return hits / factTokens.length >= 0.4;
    });

    if (overlapsMatched) continue;

    seenIds.add(fact.id);
    results.push({
      id: fact.id,
      industry: 'Cross-Deal',
      persona: 'Executive / Buyer',
      objection: 'Recalled Insight',
      tactic: cleanRecalledFactText(fact.text),
      outcome: 'Verified via Hindsight Recall',
    });
    matchedTokenSets.push(factTokens);
  }

  return results;
}
