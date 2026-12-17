import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { isValidAccountSlug, parsePlainJsonObject } from '@/lib/format';
import { extractCallFromRawText } from '@/lib/groq';
import { getAccount } from '@/lib/store';
import type { ExtractCallResponse } from '@/types/deal';

export const dynamic = 'force-dynamic';

const MAX_RAW_TEXT_CHARS = 35000;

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
      { error: 'Malformed or missing accountId.' },
      { status: 400 }
    );
  }

  if (typeof payload.rawText !== 'string') {
    return NextResponse.json(
      { error: 'Missing or invalid rawText; expected string.' },
      { status: 400 }
    );
  }

  const trimmed = payload.rawText.trim();
  if (trimmed.length === 0) {
    return NextResponse.json(
      { error: 'rawText cannot be empty.' },
      { status: 400 }
    );
  }
  if (payload.rawText.length > MAX_RAW_TEXT_CHARS) {
    return NextResponse.json(
      {
        error: `rawText exceeds maximum length of ${MAX_RAW_TEXT_CHARS} characters.`,
      },
      { status: 400 }
    );
  }

  const account = getAccount(payload.accountId);
  if (!account) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  const result = await extractCallFromRawText({
    account,
    rawText: payload.rawText,
  });

  const response: ExtractCallResponse = {
    draft: result.draft,
    extractionMode: result.extractionMode,
    modelUsed: result.modelUsed,
    latencyMs: Date.now() - startTime,
    requestId,
    warnings: result.warnings,
  };

  return NextResponse.json(response);
}
