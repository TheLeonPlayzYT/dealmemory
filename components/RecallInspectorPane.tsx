'use client';

import React from 'react';
import { BookOpen, Database, Globe2, Lock, ShieldOff, Sparkles } from 'lucide-react';
import FormattedMarkdown from '@/components/FormattedMarkdown';
import type { StagePreset } from '@/components/TopBar';
import type { AccountId, CopilotResponse, DealOrigin } from '@/types/deal';

interface RecallInspectorPaneProps {
  selectedAccountId: AccountId;
  activeAccountOrigin: DealOrigin;
  activeAccountCallsCount: number;
  stageCallLimit: StagePreset;
  includePlaybook: boolean;
  memoryEnabled: boolean;
  inspectedResponse: CopilotResponse | null;
  isCompareView: boolean;
}

export default function RecallInspectorPane({
  selectedAccountId,
  activeAccountOrigin,
  activeAccountCallsCount,
  stageCallLimit,
  includePlaybook,
  memoryEnabled,
  inspectedResponse,
  isCompareView,
}: RecallInspectorPaneProps) {
  const accountBank = `deal-${selectedAccountId}`;
  const isMemoryOffOnly =
    !isCompareView &&
    (!memoryEnabled ||
      (inspectedResponse !== null && !inspectedResponse.memoryEnabled));
  const isPlaybookLocked =
    activeAccountOrigin === 'example' ? stageCallLimit < 20 : !includePlaybook;

  return (
    <aside
      aria-label="Hindsight Recall Inspector"
      className="flex h-full min-h-0 flex-col bg-zinc-950"
    >
      {/* Header */}
      <div className="shrink-0 border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <h2 className="text-xs font-semibold tracking-tight text-zinc-100">
              Hindsight Recall Inspector
            </h2>
          </div>
          {inspectedResponse && (
            <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium uppercase text-zinc-300">
              {inspectedResponse.telemetry.hindsightMode}
            </span>
          )}
        </div>
        <p className="mt-1 font-mono text-[11px] text-zinc-500">
          {accountBank} · playbook-global
        </p>
      </div>

      {/* Body */}
      <div className="pane-scroll flex-1 space-y-4 overflow-y-auto p-4">
        {isMemoryOffOnly ? (
          <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-4 text-center">
            <ShieldOff className="mx-auto h-5 w-5 text-zinc-500" aria-hidden="true" />
            <h3 className="mt-2 text-xs font-medium text-zinc-200">
              Memory bypassed
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Switch to Memory ON or Compare Side-by-Side to inspect recalled facts.
            </p>
          </div>
        ) : !inspectedResponse ? (
          <div className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-4 text-center">
            <Database className="mx-auto h-5 w-5 text-zinc-500" aria-hidden="true" />
            <h3 className="mt-2 text-xs font-medium text-zinc-200">
              Awaiting recall
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Run Copilot to inspect Account Facts, Cross-Deal Win Patterns, and Reflect synthesis.
            </p>
          </div>
        ) : (
          <>
            {/* 1. Hindsight Reflect */}
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <Sparkles className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                Hindsight Reflect
              </h3>
              <div className="rounded-xl border border-white/[0.08] bg-zinc-900/60 p-3 text-xs leading-relaxed text-zinc-300">
                {inspectedResponse.reflectionSummary ? (
                  <FormattedMarkdown
                    content={inspectedResponse.reflectionSummary}
                  />
                ) : (
                  <p className="text-zinc-500">No reflection returned at this stage.</p>
                )}
              </div>
            </div>

            {/* 2. Account Facts */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                  <BookOpen className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Account Facts
                </h3>
                <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 tabular-nums">
                  {inspectedResponse.recalledAccountFacts.length}
                </span>
              </div>

              {inspectedResponse.recalledAccountFacts.length === 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-3 text-xs text-zinc-400">
                  {activeAccountCallsCount === 0
                    ? '0 calls logged yet. Log or extract Call #1 to populate account facts.'
                    : `No facts recalled in ${accountBank}.`}
                </div>
              ) : (
                <div className="space-y-2">
                  {inspectedResponse.recalledAccountFacts.map((fact, idx) => (
                    <article
                      key={`${fact.id}-${idx}`}
                      className="rounded-xl border border-white/[0.08] bg-zinc-900/60 p-2.5"
                    >
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[10px] text-zinc-400">
                        <span className="font-mono text-zinc-300">{fact.bankId}</span>
                        <div className="flex items-center gap-1.5 tabular-nums">
                          {fact.timestamp && <span>{fact.timestamp.slice(0, 10)}</span>}
                          {typeof fact.score === 'number' && (
                            <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1 py-0.5 font-mono text-zinc-300">
                              {fact.score.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-300">
                        {fact.text}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Cross-Deal Win Patterns */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                  <Globe2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Cross-Deal Win Patterns
                </h3>
                <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 tabular-nums">
                  {inspectedResponse.crossDealPatterns.length}
                </span>
              </div>

              {isPlaybookLocked ? (
                <div className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-3 text-xs text-zinc-400">
                  <div className="flex items-center gap-1.5 font-medium text-zinc-300">
                    <Lock className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                    <span>
                      {activeAccountOrigin === 'example'
                        ? `Playbook inactive at Call ${stageCallLimit}`
                        : 'Playbook disabled'}
                    </span>
                  </div>
                </div>
              ) : inspectedResponse.crossDealPatterns.length === 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-3 text-xs text-zinc-400">
                  No matching patterns recalled from <code className="text-zinc-300">playbook-global</code>.
                </div>
              ) : (
                <div className="space-y-2">
                  {inspectedResponse.crossDealPatterns.map((pattern, idx) => (
                    <article
                      key={`${pattern.id}-${idx}`}
                      className="rounded-xl border border-white/[0.08] bg-zinc-900/60 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                          {pattern.industry} · {pattern.persona}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 text-xs">
                        <p className="text-zinc-400">
                          <span className="font-medium text-zinc-200">Objection:</span>{' '}
                          {pattern.objection}
                        </p>
                        <p className="text-zinc-300">
                          <span className="font-medium text-zinc-100">Tactic:</span>{' '}
                          {pattern.tactic}
                        </p>
                        <p className="text-[11px] font-medium text-emerald-300">
                          {pattern.outcome}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
