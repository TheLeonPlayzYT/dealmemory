import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { anonymizeForPlaybook, extractSpeakersFromText } from '@/lib/anonymize';
import {
  VALID_OBJECTION_CATEGORIES,
  isValidAccountSlug,
  parsePlainJsonObject,
} from '@/lib/format';
import {
  isHindsightConfigured,
  retainCallNote,
  retainObjectionStatus,
  retainPlaybookPattern,
} from '@/lib/hindsight';
import {
  addCallNote,
  addPattern,
  getAccount,
  updateCallSyncResult,
  updateObjectionSyncResult,
  updatePatternSyncResult,
} from '@/lib/store';
import type {
  AccountId,
  CrossDealPattern,
  DealObjection,
  MemoryMode,
  ObjectionStatus,
  SyncStatus,
} from '@/types/deal';

export const dynamic = 'force-dynamic';

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const parsed = await parsePlainJsonObject(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const payload = parsed.data;

  if (
    typeof payload.accountId !== 'string' ||
    !isValidAccountSlug(payload.accountId)
  ) {
    return NextResponse.json(
      { error: 'Invalid or missing accountId.' },
      { status: 400 }
    );
  }

  const requiredStringFields = [
    'title',
    'stakeholderName',
    'stakeholderRole',
    'summary',
    'outcome',
  ] as const;

  for (const field of requiredStringFields) {
    if (!isNonEmptyString(payload[field])) {
      return NextResponse.json(
        { error: `Missing or invalid required field: ${field}.` },
        { status: 400 }
      );
    }
  }

  const optionalStringFields = [
    'date',
    'pricingDiscussed',
    'objectionRaised',
    'tacticUsed',
    'nextStep',
    'rawTranscript',
    'clientRequestId',
    'resolvesObjectionId',
  ] as const;

  for (const field of optionalStringFields) {
    if (payload[field] !== undefined && typeof payload[field] !== 'string') {
      return NextResponse.json(
        { error: `Invalid field type for ${field}; expected string.` },
        { status: 400 }
      );
    }
  }

  let objectionCategory: DealObjection['category'] | undefined;
  if (
    payload.objectionCategory !== undefined &&
    payload.objectionCategory !== ''
  ) {
    if (
      typeof payload.objectionCategory !== 'string' ||
      !VALID_OBJECTION_CATEGORIES.has(
        payload.objectionCategory as DealObjection['category']
      )
    ) {
      return NextResponse.json(
        { error: 'Invalid objectionCategory.' },
        { status: 400 }
      );
    }
    objectionCategory = payload.objectionCategory as DealObjection['category'];
  }

  let resolutionStatus: ObjectionStatus | undefined;
  if (
    payload.resolutionStatus !== undefined &&
    payload.resolutionStatus !== ''
  ) {
    if (
      payload.resolutionStatus !== 'open' &&
      payload.resolutionStatus !== 'mitigated' &&
      payload.resolutionStatus !== 'closed'
    ) {
      return NextResponse.json(
        { error: 'Invalid resolutionStatus.' },
        { status: 400 }
      );
    }
    resolutionStatus = payload.resolutionStatus;
  }

  if (
    payload.promoteToPlaybook !== undefined &&
    typeof payload.promoteToPlaybook !== 'boolean'
  ) {
    return NextResponse.json(
      { error: 'Invalid promoteToPlaybook; expected boolean.' },
      { status: 400 }
    );
  }

  const accountId = payload.accountId as AccountId;
  const existingAccount = getAccount(accountId);
  if (!existingAccount) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  const resolvesObjectionId =
    typeof payload.resolvesObjectionId === 'string' &&
    payload.resolvesObjectionId.trim().length > 0
      ? payload.resolvesObjectionId.trim()
      : undefined;

  if (
    resolvesObjectionId &&
    !existingAccount.objections.some((o) => o.id === resolvesObjectionId)
  ) {
    return NextResponse.json(
      { error: 'Referenced resolvesObjectionId was not found on account.' },
      { status: 404 }
    );
  }

  const added = await addCallNote({
    accountId,
    title: (payload.title as string).trim(),
    stakeholderName: (payload.stakeholderName as string).trim(),
    stakeholderRole: (payload.stakeholderRole as string).trim(),
    summary: (payload.summary as string).trim(),
    outcome: (payload.outcome as string).trim(),
    date: payload.date as string | undefined,
    pricingDiscussed: payload.pricingDiscussed as string | undefined,
    objectionRaised: payload.objectionRaised as string | undefined,
    objectionCategory,
    tacticUsed: payload.tacticUsed as string | undefined,
    nextStep: payload.nextStep as string | undefined,
    retainedToHindsight: false,
    syncStatus: isHindsightConfigured() ? 'pending_live' : 'fallback_only',
    clientRequestId: payload.clientRequestId as string | undefined,
    rawTranscript: payload.rawTranscript as string | undefined,
    resolvesObjectionId,
    resolutionStatus,
  });

  if (!added) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  if (added.deduplicated) {
    return NextResponse.json(
      {
        call: added.call,
        account: added.account,
        hindsightMode:
          added.call.syncStatus === 'synced_live' ? 'live' : 'fallback',
        syncStatus: added.call.syncStatus ?? 'fallback_only',
        redactionSummary: null,
        requestId,
        warnings: ['Duplicate clientRequestId ignored; returned existing call.'],
      },
      { status: 200 }
    );
  }

  const { call, account, updatedObjection, transition } = added;
  const warnings: string[] = [];
  const configured = isHindsightConfigured();

  const retainResult = await retainCallNote(account, call);
  if (retainResult.warning) {
    warnings.push(retainResult.warning);
  }

  const callSyncStatus: SyncStatus = !configured
    ? 'fallback_only'
    : retainResult.mode === 'live'
      ? 'synced_live'
      : 'pending_live';

  await updateCallSyncResult(account.id, call.id, {
    syncStatus: callSyncStatus,
    retainedToHindsight: callSyncStatus === 'synced_live',
    lastSyncError:
      callSyncStatus === 'pending_live' ? retainResult.warning : undefined,
  });

  let hindsightMode: MemoryMode = retainResult.mode;

  if (updatedObjection && transition) {
    const objRes = await retainObjectionStatus(
      account,
      updatedObjection,
      transition
    );
    if (objRes.warning) {
      warnings.push(objRes.warning);
    }
    if (objRes.mode !== 'live') {
      hindsightMode = 'fallback';
    }
    const objSyncStatus: SyncStatus = !configured
      ? 'fallback_only'
      : objRes.mode === 'live'
        ? 'synced_live'
        : 'pending_live';
    await updateObjectionSyncResult(account.id, updatedObjection.id, {
      syncStatus: objSyncStatus,
      lastSyncError: objSyncStatus === 'pending_live' ? objRes.warning : undefined,
    });
  }

  let redactionSummary: {
    redactionsApplied: number;
    redactionCategories: string[];
  } | null = null;

  const promoteToPlaybook = payload.promoteToPlaybook === true;
  if (promoteToPlaybook) {
    if (!call.tacticUsed) {
      warnings.push(
        'Skipped playbook-global promotion because Tactic Used is empty (unredacted call summary fallback is disabled).'
      );
    } else {
      const extraSpeakers = call.rawTranscript
        ? extractSpeakersFromText(call.rawTranscript)
        : [];
      const rawObjection =
        call.objectionRaised || updatedObjection?.title || call.title;

      const personaRedaction = anonymizeForPlaybook(
        call.stakeholderRole,
        account,
        call.stakeholderName,
        call.stakeholderRole,
        extraSpeakers
      );
      const objectionRedaction = anonymizeForPlaybook(
        rawObjection,
        account,
        call.stakeholderName,
        call.stakeholderRole,
        extraSpeakers
      );
      const tacticRedaction = anonymizeForPlaybook(
        call.tacticUsed,
        account,
        call.stakeholderName,
        call.stakeholderRole,
        extraSpeakers
      );
      const outcomeRedaction = anonymizeForPlaybook(
        call.outcome,
        account,
        call.stakeholderName,
        call.stakeholderRole,
        extraSpeakers
      );

      redactionSummary = {
        redactionsApplied:
          personaRedaction.redactionsApplied +
          objectionRedaction.redactionsApplied +
          tacticRedaction.redactionsApplied +
          outcomeRedaction.redactionsApplied,
        redactionCategories: Array.from(
          new Set([
            ...personaRedaction.redactionCategories,
            ...objectionRedaction.redactionCategories,
            ...tacticRedaction.redactionCategories,
            ...outcomeRedaction.redactionCategories,
          ])
        ),
      };

      const pattern: CrossDealPattern = {
        id: `pattern-${account.industry
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')}-${call.callNumber}-${crypto
          .randomUUID()
          .slice(0, 6)}`,
        industry: account.industry,
        persona: personaRedaction.redactedText || call.stakeholderRole,
        objection: objectionRedaction.redactedText,
        tactic: tacticRedaction.redactedText,
        outcome: outcomeRedaction.redactedText,
        confidenceLabel: 'Promoted from Live Call',
        sourceDealCount: 1,
        origin: 'user',
        sourceAccountOrigin: account.origin,
        syncStatus: configured ? 'pending_live' : 'fallback_only',
      };

      await addPattern(pattern);
      const playbookResult = await retainPlaybookPattern(pattern);
      if (playbookResult.warning) {
        warnings.push(playbookResult.warning);
      }
      if (playbookResult.mode !== 'live') {
        hindsightMode = 'fallback';
      }
      const patternSyncStatus: SyncStatus = !configured
        ? 'fallback_only'
        : playbookResult.mode === 'live'
          ? 'synced_live'
          : 'pending_live';
      await updatePatternSyncResult(pattern.id, {
        syncStatus: patternSyncStatus,
        lastSyncError:
          patternSyncStatus === 'pending_live'
            ? playbookResult.warning
            : undefined,
      });
    }
  }

  const latestAccount = getAccount(account.id) ?? account;
  const latestCall =
    latestAccount.calls.find((c) => c.id === call.id) ?? call;

  return NextResponse.json(
    {
      call: latestCall,
      account: latestAccount,
      hindsightMode,
      syncStatus: latestCall.syncStatus ?? callSyncStatus,
      redactionSummary,
      requestId,
      warnings,
    },
    { status: 201 }
  );
}
