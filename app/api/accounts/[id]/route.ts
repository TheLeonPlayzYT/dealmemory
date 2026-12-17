import { NextResponse } from 'next/server';
import { isValidAccountSlug, parsePlainJsonObject } from '@/lib/format';
import { setAccountArchived } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidAccountSlug(id)) {
    return NextResponse.json(
      { error: 'Malformed account id.' },
      { status: 400 }
    );
  }

  const parsed = await parsePlainJsonObject(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  if (typeof parsed.data.archived !== 'boolean') {
    return NextResponse.json(
      { error: 'Invalid or missing archived; expected boolean.' },
      { status: 400 }
    );
  }

  const result = await setAccountArchived(id, parsed.data.archived);
  if (!result.ok) {
    if (result.code === 'forbidden') {
      return NextResponse.json(
        { error: 'Example accounts cannot be archived.' },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  return NextResponse.json({ account: result.account });
}
