import { NextResponse } from 'next/server';
import { isValidAccountSlug, parsePlainJsonObject } from '@/lib/format';
import {
  isHindsightConfigured,
  retainObjectionStatus,
} from '@/lib/hindsight';
import {
  updateObjectionStatus,
  updateObjectionSyncResult,
} from '@/lib/store';
import type { ObjectionStatus, SyncStatus } from '@/types/deal';

export const dynamic = 'force-dynamic';

const VALID_STATUSES: ReadonlySet<ObjectionStatus> = new Set([
  'open',
  'mitigated',
  'closed',
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; objectionId: string }> }
) {
  const { id, objectionId } = await context.params;
  if (!isValidAccountSlug(id)) {
    return NextResponse.json(
      { error: 'Malformed account id.' },
      { status: 400 }
    );
  }

  if (!objectionId || !objectionId.trim()) {
    return NextResponse.json(
      { error: 'Missing objectionId.' },
      { status: 400 }
    );
  }

  const parsed = await parsePlainJsonObject(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const payload = parsed.data;
  if (
    typeof payload.status !== 'string' ||
    !VALID_STATUSES.has(payload.status as ObjectionStatus)
  ) {
    return NextResponse.json(
      {
        error:
          "Invalid or missing status. Expected 'open', 'mitigated', or 'closed'.",
      },
      { status: 400 }
    );
  }

  if (
    payload.resolutionTactic !== undefined &&
    typeof payload.resolutionTactic !== 'string'
  ) {
    return NextResponse.json(
      { error: 'Invalid resolutionTactic; expected string.' },
      { status: 400 }
    );
  }

  let callNumber: number | undefined;
  if (payload.callNumber !== undefined) {
    if (
      typeof payload.callNumber !== 'number' ||
      !Number.isFinite(payload.callNumber) ||
      payload.callNumber < 1
    ) {
      return NextResponse.json(
        { error: 'Invalid callNumber; expected positive integer.' },
        { status: 400 }
      );
    }
    callNumber = Math.floor(payload.callNumber);
  }

  const updated = await updateObjectionStatus(id, objectionId, {
    status: payload.status as ObjectionStatus,
    resolutionTactic: payload.resolutionTactic as string | undefined,
    callNumber,
  });

  if (!updated.ok) {
    return NextResponse.json(
      {
        error:
          updated.code === 'account_not_found'
            ? 'Account not found.'
            : 'Objection not found.',
      },
      { status: 404 }
    );
  }

  if (!updated.changed) {
    return NextResponse.json({
      objection: updated.objection,
      account: updated.account,
      syncStatus: updated.objection.syncStatus ?? 'fallback_only',
      warnings: [],
    });
  }

  const warnings: string[] = [];
  const configured = isHindsightConfigured();
  const retainRes = await retainObjectionStatus(
    updated.account,
    updated.objection,
    updated.transition
  );

  if (retainRes.warning) {
    warnings.push(retainRes.warning);
  }

  const syncStatus: SyncStatus = !configured
    ? 'fallback_only'
    : retainRes.mode === 'live'
      ? 'synced_live'
      : 'pending_live';

  const syncedObjection =
    (await updateObjectionSyncResult(id, objectionId, {
      syncStatus,
      lastSyncError: syncStatus === 'pending_live' ? retainRes.warning : undefined,
    })) ?? updated.objection;

  return NextResponse.json({
    objection: syncedObjection,
    account: updated.account,
    syncStatus,
    warnings,
  });
}
