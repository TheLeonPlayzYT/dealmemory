import { NextResponse } from 'next/server';
import { formatCallContent, toIsoTimestamp } from '@/lib/format';
import {
  PLAYBOOK_BANK_ID,
  accountBankId,
  isHindsightConfigured,
  resetHindsightDemoMemory,
  retain,
  retainPlaybookPattern,
  type RetainItem,
} from '@/lib/hindsight';
import {
  getStorageDiagnostics,
  getStoreState,
  markSeeded,
  resetExampleData,
} from '@/lib/store';
import { SEEDED_ACCOUNT_IDS, type MemoryMode } from '@/types/deal';

export const dynamic = 'force-dynamic';

export async function GET() {
  const store = getStoreState();
  const diagnostics = getStorageDiagnostics();
  const totalCalls = store.accounts.reduce(
    (sum, account) => sum + account.calls.length,
    0
  );

  return NextResponse.json({
    accountCount: store.accounts.length,
    totalCalls,
    patternCount: store.patterns.length,
    lastSeedMode: store.lastSeedMode,
    hindsightSeededAt: store.hindsightSeededAt,
    exampleAccountCount: diagnostics.exampleAccountCount,
    customAccountCount: diagnostics.customAccountCount,
  });
}

export async function POST(request: Request) {
  let stage: 1 | 5 | 20 = 20;
  let scope: 'examples' | 'all' = 'examples';

  const rawBody = await request.text();
  if (rawBody.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON body.' },
        { status: 400 }
      );
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: 'Request body must be a JSON object.' },
        { status: 400 }
      );
    }

    const bodyObj = parsed as Record<string, unknown>;
    const rawStage = bodyObj.stage;
    if (rawStage !== undefined) {
      if (rawStage !== 1 && rawStage !== 5 && rawStage !== 20) {
        return NextResponse.json(
          { error: 'Invalid stage. Allowed values are 1, 5, or 20.' },
          { status: 400 }
        );
      }
      stage = rawStage;
    }

    const rawScope = bodyObj.scope;
    if (rawScope !== undefined) {
      if (rawScope !== 'examples' && rawScope !== 'all') {
        return NextResponse.json(
          { error: "Invalid scope. Allowed values are 'examples' or 'all'." },
          { status: 400 }
        );
      }
      scope = rawScope;
    }
  }

  const store = await resetExampleData(scope);

  const exampleAccounts = store.accounts.filter(
    (account) => account.origin === 'example'
  );
  const hasUserPatterns = store.patterns.some(
    (pattern) => pattern.origin === 'user'
  );

  const bankIds = [
    ...(scope === 'all'
      ? SEEDED_ACCOUNT_IDS.map((id) => accountBankId(id))
      : exampleAccounts.map((account) => accountBankId(account.id))),
  ];

  // Never delete playbook-global when user-promoted patterns exist and scope is 'examples'
  if (scope === 'all' || !hasUserPatterns) {
    bankIds.push(PLAYBOOK_BANK_ID);
  }

  const resetResult = await resetHindsightDemoMemory(bankIds);
  const warnings: string[] = [...resetResult.warnings];
  let allLive = isHindsightConfigured() && resetResult.mode === 'live';

  let callsSeeded = 0;

  for (const account of exampleAccounts) {
    const bankId = accountBankId(account.id);
    const eligibleCalls = account.calls.filter(
      (call) => call.callNumber <= stage
    );

    if (eligibleCalls.length === 0) {
      continue;
    }

    const items: RetainItem[] = eligibleCalls.map((call) => ({
      content: formatCallContent(account, call),
      context: `callNumber:${call.callNumber}`,
      timestamp: toIsoTimestamp(call.date),
      documentId: `${bankId}-call-${call.callNumber}`,
      metadata: {
        accountId: account.id,
        callNumber: call.callNumber,
      },
    }));

    const retainResult = await retain(bankId, items);
    callsSeeded += retainResult.retainedCount;

    if (retainResult.warning) {
      warnings.push(retainResult.warning);
    }
    if (retainResult.mode !== 'live') {
      allLive = false;
    }
  }

  let patternsSeeded = 0;
  if (stage === 20) {
    const examplePatterns = store.patterns.filter(
      (pattern) => pattern.origin !== 'user'
    );
    const patternResults = await Promise.all(
      examplePatterns.map((pattern) => retainPlaybookPattern(pattern))
    );

    for (const res of patternResults) {
      if (res.warning) {
        warnings.push(res.warning);
      }
      if (res.mode !== 'live') {
        allLive = false;
      }
    }
    patternsSeeded = examplePatterns.length;
  }

  const mode: MemoryMode = allLive ? 'live' : 'fallback';
  await markSeeded(mode, stage);

  const diagnostics = getStorageDiagnostics();

  return NextResponse.json({
    ok: true,
    mode,
    stage,
    scope,
    accountsSeeded: exampleAccounts.length,
    callsSeeded,
    patternsSeeded,
    exampleAccountCount: diagnostics.exampleAccountCount,
    customAccountCount: diagnostics.customAccountCount,
    warnings,
  });
}
