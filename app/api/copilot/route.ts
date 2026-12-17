import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { isValidAccountSlug, parsePlainJsonObject } from '@/lib/format';
import { generateDealCopilotResponse } from '@/lib/groq';
import {
  PLAYBOOK_BANK_ID,
  accountBankId,
  getHindsightTelemetry,
  isHindsightConfigured,
  parsePatternsFromRecall,
  recall,
  reflect,
  syncPendingItems,
} from '@/lib/hindsight';
import { getAccount, listPendingSyncItems } from '@/lib/store';
import type {
  AccountId,
  CopilotResponse,
  CopilotTelemetryMode,
  CrossDealPattern,
  MemoryMode,
  RecalledFact,
} from '@/types/deal';

export const dynamic = 'force-dynamic';

function extractCallNumber(fact: RecalledFact): number | null {
  const metaCallNum = fact.metadata?.callNumber;
  if (typeof metaCallNum === 'number' && Number.isFinite(metaCallNum)) {
    return metaCallNum;
  }
  if (typeof metaCallNum === 'string' && /^\d+$/.test(metaCallNum.trim())) {
    return Number.parseInt(metaCallNum.trim(), 10);
  }

  if (typeof fact.context === 'string') {
    const match = fact.context.match(/callNumber[:=]\s*(\d+)/i);
    if (match?.[1]) {
      return Number.parseInt(match[1], 10);
    }
  }

  if (typeof fact.text === 'string') {
    const textMatch = fact.text.match(/\[Call\s*#(\d+)\]/i);
    if (textMatch?.[1]) {
      return Number.parseInt(textMatch[1], 10);
    }
  }

  return null;
}

function synthesizeStagedReflection(
  bankId: string,
  stageCallLimit: number,
  facts: RecalledFact[]
): string {
  if (facts.length === 0) {
    return `No retained memories found in ${bankId} up to Call ${stageCallLimit}.`;
  }

  const topSnippets = facts
    .slice(0, 3)
    .map(
      (fact, index) =>
        `${index + 1}. ${fact.text.slice(0, 220)}${
          fact.text.length > 220 ? '...' : ''
        }`
    )
    .join('\n');

  return `Synthesized from ${facts.length} stage-scoped memories (Call <= ${stageCallLimit}) in ${bankId}:\n${topSnippets}`;
}

export async function POST(request: Request) {
  const startTime = Date.now();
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

  if (
    payload.taskType !== 'call_brief' &&
    payload.taskType !== 'follow_up_email'
  ) {
    return NextResponse.json(
      {
        error:
          "Invalid or missing taskType. Must be 'call_brief' or 'follow_up_email'.",
      },
      { status: 400 }
    );
  }

  if (typeof payload.memoryEnabled !== 'boolean') {
    return NextResponse.json(
      { error: 'Invalid or missing memoryEnabled; expected boolean.' },
      { status: 400 }
    );
  }

  if (payload.prompt !== undefined && typeof payload.prompt !== 'string') {
    return NextResponse.json(
      { error: 'Invalid prompt; expected string.' },
      { status: 400 }
    );
  }

  if (
    payload.includePlaybook !== undefined &&
    typeof payload.includePlaybook !== 'boolean'
  ) {
    return NextResponse.json(
      { error: 'Invalid includePlaybook; expected boolean.' },
      { status: 400 }
    );
  }

  let stageCallLimit: number | undefined;
  if (payload.stageCallLimit !== undefined) {
    if (
      typeof payload.stageCallLimit !== 'number' ||
      !Number.isFinite(payload.stageCallLimit) ||
      payload.stageCallLimit < 1
    ) {
      return NextResponse.json(
        { error: 'Invalid stageCallLimit; expected a positive number.' },
        { status: 400 }
      );
    }
    stageCallLimit = Math.floor(payload.stageCallLimit);
  }

  const accountId = payload.accountId as AccountId;
  const taskType = payload.taskType;
  const memoryEnabled = payload.memoryEnabled;
  const userPrompt = payload.prompt;

  const account = getAccount(accountId);
  if (!account) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  const bankId = accountBankId(account.id);
  const warnings: string[] = [];

  // Stage replay presets apply strictly to example deals
  const effectiveStageLimit =
    account.origin === 'example' ? stageCallLimit : undefined;

  if (!memoryEnabled) {
    const groqResult = await generateDealCopilotResponse({
      account,
      taskType,
      userPrompt,
      memoryEnabled: false,
      recalledAccountFacts: [],
      crossDealPatterns: [],
      reflectionSummary: null,
      stageCallLimit: effectiveStageLimit,
    });

    warnings.push(...groqResult.warnings);

    const pendingCount = listPendingSyncItems(accountId).totalCount;

    const response: CopilotResponse = {
      accountId,
      taskType,
      memoryEnabled: false,
      output: groqResult.text,
      recalledAccountFacts: [],
      crossDealPatterns: [],
      reflectionSummary: null,
      telemetry: {
        hindsightMode: 'bypassed',
        groqMode: groqResult.mode,
        modelUsed: groqResult.modelUsed,
        latencyMs: Date.now() - startTime,
        accountBankId: bankId,
        playbookBankId: PLAYBOOK_BANK_ID,
        requestId,
        pendingSyncCount: pendingCount,
        warnings,
      },
    };

    return NextResponse.json(response);
  }

  // Hybrid outbox flush: bounded 4s sync for active account pending items before recall
  if (isHindsightConfigured() && listPendingSyncItems(accountId).totalCount > 0) {
    const syncRes = await syncPendingItems({ accountId, timeoutMs: 4000 });
    warnings.push(...syncRes.warnings);
  }

  const isStaged =
    account.origin === 'example' &&
    effectiveStageLimit !== undefined &&
    effectiveStageLimit < 20 &&
    effectiveStageLimit < account.calls.length;

  const includePlaybook =
    account.origin === 'example'
      ? (payload.includePlaybook as boolean | undefined) ??
        (effectiveStageLimit === undefined || effectiveStageLimit >= 20)
      : (payload.includePlaybook as boolean | undefined) ?? true;

  let hindsightMode: CopilotTelemetryMode = isHindsightConfigured()
    ? 'live'
    : 'fallback';
  let recalledAccountFacts: RecalledFact[] = [];
  let accountReflection: string;

  if (account.calls.length === 0) {
    // 0-Call Cold Start: skip querying empty deal-<id> bank
    accountReflection = `0 logged calls yet for ${account.name} (${account.industry}). Synthesizing a cold-start discovery plan from account metadata${
      includePlaybook ? ' and cross-deal playbook patterns' : ''
    }.`;
    if (!isHindsightConfigured()) {
      hindsightMode = 'fallback';
    }
  } else {
    const accountQuery = [
      account.name,
      account.industry,
      taskType === 'call_brief'
        ? 'pre-call brief stakeholders priorities pricing objections tactics next steps'
        : 'follow-up email stakeholders objections resolution pricing next steps',
      userPrompt?.trim() ?? '',
    ]
      .filter(Boolean)
      .join(' ');

    const accountRecall = await recall(bankId, accountQuery, {
      limit: isStaged ? 25 : 8,
      budget: 'mid',
    });
    if (accountRecall.warning) {
      warnings.push(accountRecall.warning);
    }
    hindsightMode = accountRecall.mode;

    recalledAccountFacts =
      isStaged && effectiveStageLimit !== undefined
        ? accountRecall.results
            .filter((fact) => {
              const callNum = extractCallNumber(fact);
              return callNum !== null && callNum <= effectiveStageLimit;
            })
            .slice(0, 8)
        : accountRecall.results.slice(0, 8);

    if (isStaged && effectiveStageLimit !== undefined) {
      accountReflection = synthesizeStagedReflection(
        bankId,
        effectiveStageLimit,
        recalledAccountFacts
      );
    } else {
      const reflectQuery =
        taskType === 'call_brief'
          ? `Summarize key stakeholder stances, resolved vs open objections, pricing posture, and recommended next-call strategy for ${account.name}.`
          : `Summarize agreed commitments, open objections to address, and stakeholder communication tone for a follow-up email to ${account.name}.`;

      const accountReflect = await reflect(bankId, reflectQuery, {
        budget: 'mid',
        context: `account=${account.name}; industry=${account.industry}; task=${taskType}`,
      });
      if (accountReflect.warning) {
        warnings.push(accountReflect.warning);
      }
      if (accountReflect.mode !== 'live') {
        hindsightMode = 'fallback';
      }
      accountReflection = accountReflect.text;
    }
  }

  let crossDealPatterns: CrossDealPattern[] = [];
  let reflectionSummary: string | null = accountReflection;

  if (includePlaybook) {
    const playbookQuery = [
      account.industry,
      account.stakeholders.map((s) => s.role).join(' '),
      account.objections.map((o) => o.title).join(' '),
      account.summary,
      userPrompt?.trim() ?? '',
    ]
      .filter(Boolean)
      .join(' ');

    const [playbookRecall, playbookReflect] = await Promise.all([
      recall(PLAYBOOK_BANK_ID, playbookQuery, {
        limit: 6,
        budget: 'mid',
      }),
      reflect(
        PLAYBOOK_BANK_ID,
        `Which proven cross-deal win patterns apply to a ${account.industry} deal with stakeholders (${
          account.stakeholders.map((s) => s.role).join(', ') || 'Executive buyers'
        }) and objections (${
          account.objections.map((o) => o.title).join('; ') ||
          'general enterprise security, ROI, and procurement'
        })?`,
        {
          budget: 'mid',
          context: `industry=${account.industry}; task=${taskType}`,
        }
      ),
    ]);

    if (playbookRecall.warning) {
      warnings.push(playbookRecall.warning);
    }
    if (playbookReflect.warning) {
      warnings.push(playbookReflect.warning);
    }
    if (playbookRecall.mode !== 'live' || playbookReflect.mode !== 'live') {
      hindsightMode = 'fallback';
    }

    crossDealPatterns = parsePatternsFromRecall(playbookRecall.results);

    if (playbookReflect.text.trim().length > 0) {
      reflectionSummary = `${accountReflection}\n\nCross-Deal Playbook Insight (${PLAYBOOK_BANK_ID}):\n${playbookReflect.text}`;
    }
  } else if (account.calls.length === 0) {
    hindsightMode = isHindsightConfigured()
      ? (getHindsightTelemetry().mode as MemoryMode)
      : 'fallback';
  }

  const groqResult = await generateDealCopilotResponse({
    account,
    taskType,
    userPrompt,
    memoryEnabled: true,
    recalledAccountFacts,
    crossDealPatterns,
    reflectionSummary,
    stageCallLimit: effectiveStageLimit,
    includePlaybook,
  });

  warnings.push(...groqResult.warnings);

  const remainingPending = listPendingSyncItems(accountId).totalCount;

  const response: CopilotResponse = {
    accountId,
    taskType,
    memoryEnabled: true,
    output: groqResult.text,
    recalledAccountFacts,
    crossDealPatterns,
    reflectionSummary,
    telemetry: {
      hindsightMode,
      groqMode: groqResult.mode,
      modelUsed: groqResult.modelUsed,
      latencyMs: Date.now() - startTime,
      accountBankId: bankId,
      playbookBankId: PLAYBOOK_BANK_ID,
      requestId,
      pendingSyncCount: remainingPending,
      warnings,
    },
  };

  return NextResponse.json(response);
}
