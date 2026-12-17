import { NextResponse } from 'next/server';
import { syncPendingItems } from '@/lib/hindsight';

export const dynamic = 'force-dynamic';

export async function POST() {
  const result = await syncPendingItems();
  return NextResponse.json(result);
}
