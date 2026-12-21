import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { createInitialAccounts, createInitialPatterns } from '@/data/seed';
import { slugifyAccountId } from '@/lib/format';
import {
  SEEDED_ACCOUNT_IDS,
  type AccountId,
  type CallNote,
  type CrossDealPattern,
  type DealAccount,
  type DealObjection,
  type MemoryMode,
  type ObjectionStatus,
  type ObjectionTransition,
  type SyncStatus,
} from '@/types/deal';

export const STORE_SCHEMA_VERSION = 1;

export type SeedStatusMode = 'not_seeded' | MemoryMode;

export interface DealMemoryStoreState {
  schemaVersion: number;
  accounts: DealAccount[];
  patterns: CrossDealPattern[];
  lastSeedMode: SeedStatusMode;
  seededStage?: 1 | 5 | 20 | null;
  hindsightSeededAt: string | null;
  lastSavedAt?: string | null;
  lastWriteError?: string | null;
  corruptRecoveryWarning?: string | null;
}

export interface CreateUserAccountInput {
  name: string;
  industry: string;
  dealValueArr?: string;
  targetCloseQuarter?: string;
  summary?: string;
}

export interface AddCallNoteInput {
  accountId: AccountId;
  title: string;
  stakeholderName: string;
  stakeholderRole: string;
  summary: string;
  outcome: string;
  date?: string;
  pricingDiscussed?: string;
  objectionRaised?: string;
  objectionCategory?: DealObjection['category'];
  tacticUsed?: string;
  nextStep?: string;
  retainedToHindsight?: boolean;
  syncStatus?: SyncStatus;
  clientRequestId?: string;
  rawTranscript?: string;
  resolvesObjectionId?: string;
  resolutionStatus?: ObjectionStatus;
}

export interface UpdateObjectionStatusInput {
  status: ObjectionStatus;
  resolutionTactic?: string;
  callNumber?: number;
}

export interface PendingSyncSummary {
  calls: Array<{ account: DealAccount; call: CallNote }>;
  objections: Array<{ account: DealAccount; objection: DealObjection }>;
  patterns: CrossDealPattern[];
  totalCount: number;
}

export interface StorageDiagnostics {
  driver: string;
  dataDir: string;
  filePath: string;
  schemaVersion: number;
  lastSavedAt: string | null;
  exampleAccountCount: number;
  customAccountCount: number;
  archivedAccountCount: number;
  pendingSyncCount: number;
  lastWriteError: string | null;
  corruptRecoveryWarning: string | null;
}

const SEEDED_ID_SET = new Set<string>(SEEDED_ACCOUNT_IDS);
const SEEDED_PATTERN_ID_SET = new Set<string>(
  createInitialPatterns().map((p) => p.id)
);

declare global {
  var __dealMemoryStore: DealMemoryStoreState | undefined;
  var __dealMemoryStorePath: string | undefined;
  var __dealMemoryStoreLock: Promise<void> | undefined;
  var __dealMemoryWriteSeq: number | undefined;
}

export function getDataDir(): string {
  const configured = process.env.DEALMEMORY_DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), '.data');
}

export function getStoreFilePath(): string {
  return path.join(getDataDir(), 'dealmemory.json');
}

function createInitialStoreState(
  corruptRecoveryWarning: string | null = null
): DealMemoryStoreState {
  return {
    schemaVersion: STORE_SCHEMA_VERSION,
    accounts: createInitialAccounts(),
    patterns: createInitialPatterns(),
    lastSeedMode: 'not_seeded',
    seededStage: null,
    hindsightSeededAt: null,
    lastSavedAt: null,
    lastWriteError: null,
    corruptRecoveryWarning,
  };
}

function hydrateAccount(raw: DealAccount): DealAccount {
  const now = new Date().toISOString();
  const inferredOrigin =
    raw.origin ?? (SEEDED_ID_SET.has(raw.id) ? 'example' : 'user');

  return {
    ...raw,
    origin: inferredOrigin,
    archived: Boolean(raw.archived),
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    stakeholders: Array.isArray(raw.stakeholders) ? raw.stakeholders : [],
    objections: Array.isArray(raw.objections)
      ? raw.objections.map((obj) => ({
          ...obj,
          syncStatus: obj.syncStatus ?? 'fallback_only',
        }))
      : [],
    calls: Array.isArray(raw.calls)
      ? raw.calls.map((call) => ({
          ...call,
          syncStatus:
            call.syncStatus ??
            (call.retainedToHindsight ? 'synced_live' : 'fallback_only'),
        }))
      : [],
  };
}

function hydratePattern(raw: CrossDealPattern): CrossDealPattern {
  const inferredOrigin =
    raw.origin ?? (SEEDED_PATTERN_ID_SET.has(raw.id) ? 'example' : 'user');
  return {
    ...raw,
    origin: inferredOrigin,
    sourceAccountOrigin: raw.sourceAccountOrigin ?? inferredOrigin,
    syncStatus: raw.syncStatus ?? 'fallback_only',
  };
}

function hydrateEnvelope(raw: unknown): DealMemoryStoreState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Store envelope must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.accounts) || !Array.isArray(obj.patterns)) {
    throw new Error('Store envelope is missing required accounts or patterns arrays.');
  }
  const rawAccounts = obj.accounts as DealAccount[];
  const rawPatterns = obj.patterns as CrossDealPattern[];

  const lastSeedMode: SeedStatusMode =
    obj.lastSeedMode === 'live' ||
    obj.lastSeedMode === 'fallback' ||
    obj.lastSeedMode === 'not_seeded'
      ? obj.lastSeedMode
      : 'not_seeded';

  const seededStage =
    obj.seededStage === 1 || obj.seededStage === 5 || obj.seededStage === 20
      ? obj.seededStage
      : null;

  return {
    schemaVersion:
      typeof obj.schemaVersion === 'number'
        ? obj.schemaVersion
        : STORE_SCHEMA_VERSION,
    accounts: rawAccounts.map(hydrateAccount),
    patterns: rawPatterns.map(hydratePattern),
    lastSeedMode,
    seededStage,
    hindsightSeededAt:
      typeof obj.hindsightSeededAt === 'string' ? obj.hindsightSeededAt : null,
    lastSavedAt:
      typeof obj.lastSavedAt === 'string' ? obj.lastSavedAt : null,
    lastWriteError:
      typeof obj.lastWriteError === 'string' ? obj.lastWriteError : null,
    corruptRecoveryWarning:
      typeof obj.corruptRecoveryWarning === 'string'
        ? obj.corruptRecoveryWarning
        : null,
  };
}

function writeEnvelopeSync(filePath: string, state: DealMemoryStoreState): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const seq = (globalThis.__dealMemoryWriteSeq ?? 0) + 1;
  globalThis.__dealMemoryWriteSeq = seq;
  const tmpPath = path.join(
    dir,
    `dealmemory.json.tmp-${process.pid}-${seq}`
  );
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function persistStoreState(state: DealMemoryStoreState): Promise<void> {
  const filePath = getStoreFilePath();
  const dir = path.dirname(filePath);
  await fsPromises.mkdir(dir, { recursive: true });

  const seq = (globalThis.__dealMemoryWriteSeq ?? 0) + 1;
  globalThis.__dealMemoryWriteSeq = seq;
  const tmpPath = path.join(
    dir,
    `dealmemory.json.tmp-${process.pid}-${seq}`
  );

  const nextSavedAt = new Date().toISOString();
  const payload = JSON.stringify({ ...state, lastSavedAt: nextSavedAt }, null, 2);

  try {
    await fsPromises.writeFile(tmpPath, payload, 'utf8');

    const retryDelaysMs = [25, 50, 100, 150, 200];
    let lastErr: unknown = null;

    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
      try {
        await fsPromises.rename(tmpPath, filePath);
        state.lastSavedAt = nextSavedAt;
        state.lastWriteError = null;
        return;
      } catch (err) {
        lastErr = err;
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (
          (code === 'EPERM' || code === 'EBUSY') &&
          attempt < retryDelaysMs.length
        ) {
          await sleepMs(retryDelaysMs[attempt]);
          continue;
        }
        break;
      }
    }

    throw lastErr;
  } catch (err) {
    state.lastWriteError =
      err instanceof Error ? err.message : String(err);
    await fsPromises.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

async function commitWithRollback<T>(
  state: DealMemoryStoreState,
  mutate: (draft: DealMemoryStoreState) => T
): Promise<T> {
  const draft = structuredClone(state);
  const result = mutate(draft);
  try {
    await persistStoreState(draft);
  } catch (err) {
    state.lastWriteError =
      err instanceof Error ? err.message : String(err);
    throw err;
  }
  globalThis.__dealMemoryStore = draft;
  globalThis.__dealMemoryStorePath = getStoreFilePath();
  return result;
}

function loadOrInitializeStoreSync(): DealMemoryStoreState {
  const filePath = getStoreFilePath();

  if (globalThis.__dealMemoryStore && globalThis.__dealMemoryStorePath === filePath) {
    return globalThis.__dealMemoryStore;
  }

  let state: DealMemoryStoreState;

  if (fs.existsSync(filePath)) {
    try {
      const rawText = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(rawText) as unknown;
      state = hydrateEnvelope(parsed);
      if (!state.lastSavedAt) {
        try {
          state.lastSavedAt = fs.statSync(filePath).mtime.toISOString();
        } catch {
          // ignore stat error
        }
      }
    } catch {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const corruptPath = path.join(
        path.dirname(filePath),
        `dealmemory.json.corrupt.${timestamp}`
      );
      try {
        fs.renameSync(filePath, corruptPath);
      } catch {
        try {
          fs.copyFileSync(filePath, corruptPath);
          fs.unlinkSync(filePath);
        } catch {
          // Best-effort quarantine
        }
      }
      const warning = `Corrupt dealmemory.json was quarantined to ${path.basename(
        corruptPath
      )} and store was re-initialized.`;
      state = createInitialStoreState(warning);
      try {
        writeEnvelopeSync(filePath, state);
      } catch (writeErr) {
        state.lastWriteError =
          writeErr instanceof Error ? writeErr.message : String(writeErr);
      }
    }
  } else {
    state = createInitialStoreState(null);
    try {
      writeEnvelopeSync(filePath, state);
    } catch (writeErr) {
      state.lastWriteError =
        writeErr instanceof Error ? writeErr.message : String(writeErr);
    }
  }

  globalThis.__dealMemoryStore = state;
  globalThis.__dealMemoryStorePath = filePath;
  return state;
}

export async function withStoreLock<T>(
  fn: (state: DealMemoryStoreState) => Promise<T> | T
): Promise<T> {
  const previous = globalThis.__dealMemoryStoreLock ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalThis.__dealMemoryStoreLock = previous.then(() => current);

  await previous;
  try {
    const state = loadOrInitializeStoreSync();
    return await fn(state);
  } finally {
    release();
  }
}

export function getStoreState(): DealMemoryStoreState {
  return loadOrInitializeStoreSync();
}

export function getAccounts(options?: {
  includeArchived?: boolean;
}): DealAccount[] {
  const accounts = getStoreState().accounts;
  if (options?.includeArchived) {
    return accounts;
  }
  return accounts.filter((account) => !account.archived);
}

export function getAccount(id: AccountId): DealAccount | undefined {
  return getStoreState().accounts.find((account) => account.id === id);
}

export function getPatterns(): CrossDealPattern[] {
  return getStoreState().patterns;
}

export async function createUserAccount(
  input: CreateUserAccountInput
): Promise<DealAccount> {
  return withStoreLock(async (state) =>
    commitWithRollback(state, (draft) => {
      const now = new Date().toISOString();
      const id = slugifyAccountId(
        input.name,
        draft.accounts.map((a) => a.id)
      );

      const account: DealAccount = {
        id,
        name: input.name.trim(),
        industry: input.industry.trim(),
        stage: 'Discovery',
        dealValueArr: input.dealValueArr?.trim() || 'TBD',
        targetCloseQuarter: input.targetCloseQuarter?.trim() || 'TBD',
        summary:
          input.summary?.trim() ||
          `Active ${input.industry.trim()} deal opportunity for ${input.name.trim()}.`,
        origin: 'user',
        archived: false,
        createdAt: now,
        updatedAt: now,
        stakeholders: [],
        objections: [],
        calls: [],
      };

      draft.accounts.push(account);
      return account;
    })
  );
}

export async function setAccountArchived(
  accountId: AccountId,
  archived: boolean
): Promise<
  | { ok: true; account: DealAccount }
  | { ok: false; code: 'not_found' | 'forbidden' }
> {
  return withStoreLock(async (state) => {
    const existing = state.accounts.find((item) => item.id === accountId);
    if (!existing) {
      return { ok: false, code: 'not_found' };
    }
    if (existing.origin === 'example') {
      return { ok: false, code: 'forbidden' };
    }

    return commitWithRollback(state, (draft) => {
      const account = draft.accounts.find((item) => item.id === accountId)!;
      account.archived = archived;
      account.updatedAt = new Date().toISOString();
      return { ok: true as const, account };
    });
  });
}

export async function addPattern(
  pattern: CrossDealPattern
): Promise<CrossDealPattern[]> {
  return withStoreLock(async (state) => {
    if (state.patterns.some((p) => p.id === pattern.id)) {
      return state.patterns;
    }
    return commitWithRollback(state, (draft) => {
      draft.patterns.push(pattern);
      return draft.patterns;
    });
  });
}

export async function updatePatternSyncResult(
  patternId: string,
  result: { syncStatus: SyncStatus; lastSyncError?: string }
): Promise<CrossDealPattern | null> {
  return withStoreLock(async (state) => {
    if (!state.patterns.some((p) => p.id === patternId)) return null;
    return commitWithRollback(state, (draft) => {
      const pattern = draft.patterns.find((p) => p.id === patternId)!;
      pattern.syncStatus = result.syncStatus;
      if (result.lastSyncError) {
        pattern.lastSyncError = result.lastSyncError;
      } else {
        delete pattern.lastSyncError;
      }
      return pattern;
    });
  });
}

export async function addCallNote(
  input: AddCallNoteInput
): Promise<{
  call: CallNote;
  account: DealAccount;
  updatedObjection?: DealObjection;
  transition?: ObjectionTransition;
  deduplicated?: boolean;
} | null> {
  return withStoreLock(async (state) => {
    const existingAccount = state.accounts.find(
      (item) => item.id === input.accountId
    );
    if (!existingAccount) {
      return null;
    }

    const normalizedClientRequestId = input.clientRequestId?.trim() || undefined;
    if (normalizedClientRequestId) {
      const existing = existingAccount.calls.find(
        (c) => c.clientRequestId === normalizedClientRequestId
      );
      if (existing) {
        return { call: existing, account: existingAccount, deduplicated: true };
      }
    }

    return commitWithRollback(state, (draft) => {
      const account = draft.accounts.find((item) => item.id === input.accountId)!;
      const now = new Date().toISOString();
      const maxCallNumber = account.calls.reduce(
        (max, call) => Math.max(max, call.callNumber),
        0
      );
      const callNumber = maxCallNumber + 1;
      const date = input.date?.trim() || now.slice(0, 10);

      const call: CallNote = {
        id: crypto.randomUUID(),
        accountId: input.accountId,
        callNumber,
        date,
        title: input.title.trim(),
        stakeholderName: input.stakeholderName.trim(),
        stakeholderRole: input.stakeholderRole.trim(),
        summary: input.summary.trim(),
        pricingDiscussed: input.pricingDiscussed?.trim() || undefined,
        objectionRaised: input.objectionRaised?.trim() || undefined,
        objectionCategory: input.objectionCategory,
        tacticUsed: input.tacticUsed?.trim() || undefined,
        outcome: input.outcome.trim(),
        nextStep: input.nextStep?.trim() || 'Follow up with stakeholder summary',
        retainedToHindsight: input.retainedToHindsight ?? false,
        syncStatus: input.syncStatus ?? 'pending_live',
        clientRequestId: normalizedClientRequestId,
        rawTranscript: input.rawTranscript?.trim() || undefined,
      };

      account.calls.push(call);

      // Auto-upsert stakeholder from call if not already tracked
      const normalizedName = call.stakeholderName.toLowerCase();
      const existingStakeholder = account.stakeholders.find(
        (s) => s.name.trim().toLowerCase() === normalizedName
      );
      if (!existingStakeholder) {
        account.stakeholders.push({
          id: `stk-${crypto.randomUUID().slice(0, 8)}`,
          name: call.stakeholderName,
          role: call.stakeholderRole,
          stance: 'neutral',
          priorities: [],
          communicationPreference: 'Direct executive summaries and clear next steps.',
        });
      }

      let updatedObjection: DealObjection | undefined;
      let transition: ObjectionTransition | undefined;

      if (input.resolvesObjectionId) {
        const targetObj = account.objections.find(
          (obj) => obj.id === input.resolvesObjectionId
        );
        if (targetObj) {
          const toStatus: ObjectionStatus = input.resolutionStatus ?? 'closed';
          const fromStatus = targetObj.status;
          transition = {
            fromStatus,
            toStatus,
            callNumber,
            tacticUsed: call.tacticUsed || undefined,
            updatedAt: now,
          };
          targetObj.status = toStatus;
          targetObj.updatedAt = now;
          if (call.tacticUsed) {
            targetObj.resolutionTactic = call.tacticUsed;
          }
          if (toStatus === 'closed') {
            targetObj.closedInCallNumber = callNumber;
          } else {
            delete targetObj.closedInCallNumber;
          }
          if (toStatus === 'mitigated') {
            targetObj.mitigatedInCallNumber = callNumber;
          } else if (toStatus === 'open') {
            delete targetObj.mitigatedInCallNumber;
          }
          targetObj.statusHistory = [...(targetObj.statusHistory ?? []), transition];
          targetObj.syncStatus = 'pending_live';
          delete targetObj.lastSyncError;
          updatedObjection = targetObj;
        }
      }

      // Create any distinct new objection even if this call also resolved an existing one
      if (
        call.objectionRaised &&
        (!updatedObjection ||
          call.objectionRaised.trim().toLowerCase() !==
            updatedObjection.title.trim().toLowerCase())
      ) {
        const newObj: DealObjection = {
          id: `${input.accountId}-obj-${crypto.randomUUID().slice(0, 8)}`,
          category: call.objectionCategory ?? 'pricing_budget',
          title: call.objectionRaised,
          detail: call.summary,
          raisedBy: `${call.stakeholderName} (${call.stakeholderRole})`,
          raisedInCallNumber: callNumber,
          status: 'open',
          resolutionTactic: call.tacticUsed,
          updatedAt: now,
          syncStatus: 'fallback_only',
        };
        account.objections.push(newObj);
      }

      account.updatedAt = now;
      return { call, account, updatedObjection, transition };
    });
  });
}

export async function updateCallSyncResult(
  accountId: AccountId,
  callId: string,
  result: {
    syncStatus: SyncStatus;
    retainedToHindsight: boolean;
    lastSyncError?: string;
  }
): Promise<CallNote | null> {
  return withStoreLock(async (state) => {
    const existingAccount = state.accounts.find((a) => a.id === accountId);
    if (!existingAccount?.calls.some((c) => c.id === callId)) return null;

    return commitWithRollback(state, (draft) => {
      const account = draft.accounts.find((a) => a.id === accountId)!;
      const call = account.calls.find((c) => c.id === callId)!;
      call.syncStatus = result.syncStatus;
      call.retainedToHindsight = result.retainedToHindsight;
      if (result.lastSyncError) {
        call.lastSyncError = result.lastSyncError;
      } else {
        delete call.lastSyncError;
      }
      return call;
    });
  });
}

export async function updateObjectionStatus(
  accountId: AccountId,
  objectionId: string,
  input: UpdateObjectionStatusInput
): Promise<
  | {
      ok: true;
      objection: DealObjection;
      account: DealAccount;
      transition: ObjectionTransition;
      changed: boolean;
    }
  | { ok: false; code: 'account_not_found' | 'objection_not_found' }
> {
  return withStoreLock(async (state) => {
    const existingAccount = state.accounts.find((item) => item.id === accountId);
    if (!existingAccount) {
      return { ok: false, code: 'account_not_found' };
    }

    const existingObjection = existingAccount.objections.find(
      (obj) => obj.id === objectionId
    );
    if (!existingObjection) {
      return { ok: false, code: 'objection_not_found' };
    }

    const hasTacticInput = input.resolutionTactic !== undefined;
    const nextTactic = hasTacticInput
      ? input.resolutionTactic!.trim() || undefined
      : existingObjection.resolutionTactic;
    const statusChanged = existingObjection.status !== input.status;
    const tacticChanged =
      hasTacticInput && nextTactic !== existingObjection.resolutionTactic;

    if (!statusChanged && !tacticChanged) {
      const latest = existingObjection.statusHistory?.[
        existingObjection.statusHistory.length - 1
      ] ?? {
        fromStatus: existingObjection.status,
        toStatus: existingObjection.status,
        callNumber: input.callNumber,
        tacticUsed: existingObjection.resolutionTactic,
        updatedAt: existingObjection.updatedAt ?? new Date().toISOString(),
      };
      return {
        ok: true,
        objection: existingObjection,
        account: existingAccount,
        transition: latest,
        changed: false,
      };
    }

    return commitWithRollback(state, (draft) => {
      const account = draft.accounts.find((item) => item.id === accountId)!;
      const objection = account.objections.find((obj) => obj.id === objectionId)!;
      const now = new Date().toISOString();
      const fromStatus = objection.status;
      const toStatus = input.status;
      const fallbackCallNum =
        input.callNumber ?? (account.calls.length > 0 ? account.calls.length : 1);

      const transition: ObjectionTransition = {
        fromStatus,
        toStatus,
        callNumber: input.callNumber,
        tacticUsed: hasTacticInput ? nextTactic : undefined,
        updatedAt: now,
      };

      objection.status = toStatus;
      objection.updatedAt = now;
      if (hasTacticInput) {
        if (nextTactic) {
          objection.resolutionTactic = nextTactic;
        } else {
          delete objection.resolutionTactic;
        }
      }

      if (toStatus === 'closed') {
        objection.closedInCallNumber =
          input.callNumber ?? objection.closedInCallNumber ?? fallbackCallNum;
      } else {
        delete objection.closedInCallNumber;
      }

      if (toStatus === 'mitigated') {
        objection.mitigatedInCallNumber =
          input.callNumber ?? objection.mitigatedInCallNumber ?? fallbackCallNum;
      } else if (toStatus === 'open') {
        delete objection.mitigatedInCallNumber;
      }

      objection.statusHistory = [...(objection.statusHistory ?? []), transition];
      objection.syncStatus = 'pending_live';
      delete objection.lastSyncError;
      account.updatedAt = now;

      return { ok: true as const, objection, account, transition, changed: true };
    });
  });
}

export async function updateObjectionSyncResult(
  accountId: AccountId,
  objectionId: string,
  result: { syncStatus: SyncStatus; lastSyncError?: string }
): Promise<DealObjection | null> {
  return withStoreLock(async (state) => {
    const existingAccount = state.accounts.find((a) => a.id === accountId);
    if (!existingAccount?.objections.some((o) => o.id === objectionId)) {
      return null;
    }

    return commitWithRollback(state, (draft) => {
      const account = draft.accounts.find((a) => a.id === accountId)!;
      const objection = account.objections.find((o) => o.id === objectionId)!;
      objection.syncStatus = result.syncStatus;
      if (result.lastSyncError) {
        objection.lastSyncError = result.lastSyncError;
      } else {
        delete objection.lastSyncError;
      }
      return objection;
    });
  });
}

export async function resetExampleData(
  scope: 'examples' | 'all' = 'examples'
): Promise<DealMemoryStoreState> {
  return withStoreLock(async (state) =>
    commitWithRollback(state, (draft) => {
      const freshExamples = createInitialAccounts();
      const freshPatterns = createInitialPatterns();

      if (scope === 'all') {
        draft.accounts = freshExamples;
        draft.patterns = freshPatterns;
        draft.lastSeedMode = 'not_seeded';
        draft.seededStage = null;
        draft.hindsightSeededAt = null;
      } else {
        const userAccounts = draft.accounts.filter(
          (account) => account.origin === 'user'
        );
        const userPatterns = draft.patterns.filter(
          (pattern) => pattern.origin === 'user'
        );
        draft.accounts = [...freshExamples, ...userAccounts];
        draft.patterns = [...freshPatterns, ...userPatterns];
      }
      return draft;
    })
  );
}

export async function markSeeded(
  mode: MemoryMode,
  stageCallLimit?: 1 | 5 | 20
): Promise<DealMemoryStoreState> {
  return withStoreLock(async (state) =>
    commitWithRollback(state, (draft) => {
      draft.lastSeedMode = mode;
      draft.seededStage = stageCallLimit ?? 20;
      draft.hindsightSeededAt = new Date().toISOString();

      for (const account of draft.accounts) {
        if (account.origin !== 'example') {
          continue;
        }
        for (const call of account.calls) {
          if (stageCallLimit === undefined || call.callNumber <= stageCallLimit) {
            call.retainedToHindsight = true;
            call.syncStatus = mode === 'live' ? 'synced_live' : 'fallback_only';
            delete call.lastSyncError;
          } else {
            call.retainedToHindsight = false;
            call.syncStatus = 'fallback_only';
          }
        }
        for (const obj of account.objections) {
          obj.syncStatus = mode === 'live' ? 'synced_live' : 'fallback_only';
        }
      }

      for (const pattern of draft.patterns) {
        if (pattern.origin === 'user') {
          continue;
        }
        if (stageCallLimit === undefined || stageCallLimit >= 20) {
          pattern.syncStatus = mode === 'live' ? 'synced_live' : 'fallback_only';
        } else {
          pattern.syncStatus = 'fallback_only';
        }
      }

      return draft;
    })
  );
}

export function listPendingSyncItems(
  accountId?: AccountId
): PendingSyncSummary {
  const state = getStoreState();
  const calls: Array<{ account: DealAccount; call: CallNote }> = [];
  const objections: Array<{ account: DealAccount; objection: DealObjection }> =
    [];

  for (const account of state.accounts) {
    if (accountId && account.id !== accountId) continue;
    for (const call of account.calls) {
      if (call.syncStatus === 'pending_live') {
        calls.push({ account, call });
      }
    }
    for (const objection of account.objections) {
      if (objection.syncStatus === 'pending_live') {
        objections.push({ account, objection });
      }
    }
  }

  const patterns = accountId
    ? []
    : state.patterns.filter((pattern) => pattern.syncStatus === 'pending_live');

  return {
    calls,
    objections,
    patterns,
    totalCount: calls.length + objections.length + patterns.length,
  };
}

export function getStorageDiagnostics(): StorageDiagnostics {
  const state = getStoreState();
  const dataDir = getDataDir();
  const filePath = getStoreFilePath();

  let exampleAccountCount = 0;
  let customAccountCount = 0;
  let archivedAccountCount = 0;

  for (const account of state.accounts) {
    if (account.origin === 'example') {
      exampleAccountCount += 1;
    } else {
      customAccountCount += 1;
    }
    if (account.archived) {
      archivedAccountCount += 1;
    }
  }

  const pending = listPendingSyncItems();

  return {
    driver: 'local_json',
    dataDir,
    filePath,
    schemaVersion: state.schemaVersion,
    lastSavedAt: state.lastSavedAt ?? null,
    exampleAccountCount,
    customAccountCount,
    archivedAccountCount,
    pendingSyncCount: pending.totalCount,
    lastWriteError: state.lastWriteError ?? null,
    corruptRecoveryWarning: state.corruptRecoveryWarning ?? null,
  };
}
