import { NextResponse } from 'next/server';
import {
  GROQ_FALLBACK_MODEL,
  GROQ_PRIMARY_MODEL,
  getGroqTelemetry,
  isGroqConfigured,
} from '@/lib/groq';
import { getHindsightConfig, getHindsightTelemetry } from '@/lib/hindsight';
import { getStorageDiagnostics, getStoreState } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const hindsightConfig = getHindsightConfig();
  const hindsightTelemetry = getHindsightTelemetry();
  const groqConfigured = isGroqConfigured();
  const groqTelemetry = getGroqTelemetry();
  const store = getStoreState();
  const diagnostics = getStorageDiagnostics();

  const activeAccounts = store.accounts.filter((account) => !account.archived);
  const totalCalls = activeAccounts.reduce(
    (sum, account) => sum + account.calls.length,
    0
  );

  const seeded = store.lastSeedMode !== 'not_seeded';

  return NextResponse.json({
    status: 'ok',
    hindsight: {
      configured: hindsightConfig.configured,
      baseUrl: hindsightConfig.baseUrl,
      mode: hindsightTelemetry.mode,
      lastError: hindsightTelemetry.lastError,
      seeded,
      lastSeedMode: store.lastSeedMode,
      hindsightSeededAt: store.hindsightSeededAt,
    },
    groq: {
      configured: groqConfigured,
      primaryModel: GROQ_PRIMARY_MODEL,
      fallbackModel: GROQ_FALLBACK_MODEL,
      mode: groqTelemetry.mode,
      lastError: groqTelemetry.lastError,
    },
    store: {
      accountCount: activeAccounts.length,
      totalCalls,
      lastSeedMode: store.lastSeedMode,
      hindsightSeededAt: store.hindsightSeededAt,
    },
    storage: {
      driver: diagnostics.driver,
      dataDir: diagnostics.dataDir,
      schemaVersion: diagnostics.schemaVersion,
      lastSavedAt: diagnostics.lastSavedAt,
      exampleAccountCount: diagnostics.exampleAccountCount,
      customAccountCount: diagnostics.customAccountCount,
      archivedAccountCount: diagnostics.archivedAccountCount,
      pendingSyncCount: diagnostics.pendingSyncCount,
      lastWriteError: diagnostics.lastWriteError,
      corruptRecoveryWarning: diagnostics.corruptRecoveryWarning,
    },
  });
}
