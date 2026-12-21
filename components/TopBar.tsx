'use client';

import React from 'react';
import { BrainCircuit, RefreshCw, RotateCcw } from 'lucide-react';
import type { AccountId, DealOrigin, MemoryMode } from '@/types/deal';

export type StagePreset = 1 | 5 | 20;

export interface HealthStatus {
  status: string;
  hindsight: {
    configured: boolean;
    baseUrl: string;
    mode: MemoryMode;
    seeded: boolean;
    lastSeedMode: 'not_seeded' | 'live' | 'fallback';
    hindsightSeededAt: string | null;
    lastError?: string | null;
  };
  groq: {
    configured: boolean;
    primaryModel: string;
    fallbackModel: string;
    mode: MemoryMode;
    lastError?: string | null;
  };
  storage?: {
    driver: string;
    dataDir: string;
    schemaVersion: number;
    lastSavedAt: string | null;
    exampleAccountCount: number;
    customAccountCount: number;
    archivedAccountCount: number;
    pendingSyncCount: number;
    lastWriteError?: string | null;
    corruptRecoveryWarning?: string | null;
  };
  store: {
    accountCount: number;
    totalCalls: number;
    lastSeedMode: 'not_seeded' | 'live' | 'fallback';
    hindsightSeededAt: string | null;
  };
}

interface TopBarProps {
  selectedAccountId: AccountId;
  activeAccountOrigin: DealOrigin;
  health: HealthStatus | null;
  stageCallLimit: StagePreset;
  onSelectStage: (stage: StagePreset) => void;
  onResetAndSeed: () => void;
  onSyncPending: () => void;
  isSeeding: boolean;
  isSyncing: boolean;
}

const STAGE_OPTIONS: Array<{
  stage: StagePreset;
  label: string;
}> = [
  { stage: 1, label: 'Call 1: Cold Start' },
  { stage: 5, label: 'Call 5: Account Memory' },
  { stage: 20, label: 'Call 20: Cross-Deal Mastery' },
];

export default function TopBar({
  selectedAccountId,
  activeAccountOrigin,
  health,
  stageCallLimit,
  onSelectStage,
  onResetAndSeed,
  onSyncPending,
  isSeeding,
  isSyncing,
}: TopBarProps) {
  const hindsightMode = health?.hindsight.mode ?? 'fallback';
  const groqMode = health?.groq.mode ?? 'fallback';
  const primaryModel = (health?.groq.primaryModel ?? 'openai/gpt-oss-120b').replace(
    'openai/',
    ''
  );
  const pendingSyncCount = health?.storage?.pendingSyncCount ?? 0;
  const accountCount = health?.store.accountCount;
  const totalCalls = health?.store.totalCalls;

  return (
    <header className="shrink-0 border-b border-white/[0.08] bg-zinc-950">
      {/* Row 1: 56px */}
      <div className="flex h-14 items-center justify-between gap-4 border-b border-white/[0.06] px-4 lg:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04]">
            <BrainCircuit className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          </div>
          <h1 className="text-sm font-semibold tracking-tight text-zinc-100">
            DealMemory
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          {activeAccountOrigin === 'example' ? (
            <>
              <div className="sm:hidden">
                <label htmlFor="mobile-stage-select" className="sr-only">
                  Example Replay Stage
                </label>
                <select
                  id="mobile-stage-select"
                  value={stageCallLimit}
                  onChange={(e) =>
                    onSelectStage(Number(e.target.value) as StagePreset)
                  }
                  className="max-w-[145px] truncate rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-[11px] font-medium text-zinc-200 focus:border-emerald-500/50 focus:outline-none"
                >
                  {STAGE_OPTIONS.map((option) => (
                    <option key={option.stage} value={option.stage}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="hidden items-center gap-2 sm:flex">
              <span className="text-[11px] font-medium text-zinc-500">
                Example Replay
              </span>
              <div
                role="group"
                aria-label="Interaction Stage Presets"
                className="inline-flex items-center rounded-lg border border-white/[0.08] bg-zinc-900/70 p-0.5"
              >
                {STAGE_OPTIONS.map((option) => {
                  const active = stageCallLimit === option.stage;
                  return (
                    <button
                      key={option.stage}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectStage(option.stage)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'bg-white/[0.08] text-zinc-100'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
            </>
          ) : (
            <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300">
              All Logged Calls
            </span>
          )}

          {pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={onSyncPending}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="tabular-nums">
                {isSyncing ? 'Syncing...' : `Sync (${pendingSyncCount})`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onResetAndSeed}
            disabled={isSeeding}
            aria-label="Reset Example Deals"
            title="Reset Example Deals (preserves your custom deals & promoted playbook patterns)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-zinc-900/70 text-zinc-400 transition-colors hover:border-white/[0.15] hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${isSeeding ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Row 2: 40px Compact Telemetry Sub-bar */}
      <div className="flex h-10 items-center justify-between gap-4 bg-zinc-950/60 px-4 text-[11px] text-zinc-400 lg:px-5">
        <div className="flex min-w-0 items-center gap-2 font-mono">
          <span className="inline-flex items-center gap-1.5 truncate">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                hindsightMode === 'live' ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">
              Hindsight: <span className="text-zinc-300">deal-{selectedAccountId}</span>
            </span>
          </span>
          <span className="hidden text-zinc-600 sm:inline">•</span>
          <span className="hidden truncate sm:inline">
            Groq: <span className="text-zinc-300">{primaryModel}</span>
          </span>
          <span className="hidden text-zinc-600 sm:inline">•</span>
          <span className="hidden text-zinc-300 sm:inline">
            {hindsightMode === 'live' && groqMode === 'live' ? 'Live' : 'Local'}
          </span>
        </div>

        <div className="shrink-0 font-mono text-zinc-400 tabular-nums">
          {accountCount !== undefined && totalCalls !== undefined
            ? `${accountCount} accounts · ${totalCalls} calls`
            : 'Loading...'}
        </div>
      </div>
    </header>
  );
}
