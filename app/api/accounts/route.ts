import { NextResponse } from 'next/server';
import { parsePlainJsonObject } from '@/lib/format';
import {
  createUserAccount,
  getAccounts,
  getPatterns,
  getStorageDiagnostics,
} from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const includeArchived = url.searchParams.get('includeArchived') === 'true';

  const accounts = getAccounts({ includeArchived });
  const diagnostics = getStorageDiagnostics();
  const patterns = getPatterns();
  const totalCalls = accounts.reduce(
    (sum, account) => sum + account.calls.length,
    0
  );

  return NextResponse.json({
    accounts,
    archivedCount: diagnostics.archivedAccountCount,
    patterns,
    totalCalls,
  });
}

export async function POST(request: Request) {
  const parsed = await parsePlainJsonObject(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const payload = parsed.data;
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const industry =
    typeof payload.industry === 'string' ? payload.industry.trim() : '';

  if (!name) {
    return NextResponse.json(
      { error: 'Missing or invalid required field: name.' },
      { status: 400 }
    );
  }
  if (!industry) {
    return NextResponse.json(
      { error: 'Missing or invalid required field: industry.' },
      { status: 400 }
    );
  }

  const optionalFields = [
    'dealValueArr',
    'targetCloseQuarter',
    'summary',
  ] as const;
  for (const field of optionalFields) {
    if (payload[field] !== undefined && typeof payload[field] !== 'string') {
      return NextResponse.json(
        { error: `Invalid field type for ${field}; expected string.` },
        { status: 400 }
      );
    }
  }

  const account = await createUserAccount({
    name,
    industry,
    dealValueArr: payload.dealValueArr as string | undefined,
    targetCloseQuarter: payload.targetCloseQuarter as string | undefined,
    summary: payload.summary as string | undefined,
  });

  return NextResponse.json({ account }, { status: 201 });
}
