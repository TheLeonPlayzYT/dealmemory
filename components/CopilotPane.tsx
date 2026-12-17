'use client';

import React, { useId, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  Columns2,
  Copy,
  FileText,
  Globe2,
  Mail,
  Play,
  RefreshCw,
  ShieldOff,
  Timer,
} from 'lucide-react';
import type { StagePreset } from '@/components/TopBar';
import type { CopilotResponse, DealAccount } from '@/types/deal';

interface CopilotPaneProps {
  account: DealAccount | null;
  stageCallLimit: StagePreset;
  includePlaybook: boolean;
  onToggleIncludePlaybook: (enabled: boolean) => void;
  taskType: 'call_brief' | 'follow_up_email';
  onChangeTaskType: (taskType: 'call_brief' | 'follow_up_email') => void;
  memoryEnabled: boolean;
  onToggleMemory: (enabled: boolean) => void;
  prompt: string;
  onChangePrompt: (prompt: string) => void;
  onGenerateSingle: () => void;
  onCompareBeforeAfter: () => void;
  isGenerating: boolean;
  isComparing: boolean;
  singleResult: CopilotResponse | null;
  compareResults: { off: CopilotResponse; on: CopilotResponse } | null;
  isStale: boolean;
  errorMessage: string | null;
}

function buildDynamicQuickPrompts(account: DealAccount | null): string[] {
  if (!account) return [];

  const activeObjections = account.objections.filter(
    (o) => o.status !== 'closed'
  );
  const prompts: string[] = [];

  if (activeObjections.length > 0) {
    prompts.push(`Address active objection: ${activeObjections[0].title}`);
  }
  if (activeObjections.length > 1) {
    prompts.push(
      `Resolve ${activeObjections[0].category.replace(/_/g, ' ')} & ${activeObjections[1].title}`
    );
  }
  if (account.calls.length === 0) {
    prompts.push(
      `Prepare Call 1 discovery brief for ${account.name} (${account.industry})`
    );
  } else {
    prompts.push(
      `Summarize open blockers and next steps for ${account.targetCloseQuarter} close`
    );
  }

  return prompts.slice(0, 3);
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRegex.exec(text);
  let keyCounter = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    keyCounter += 1;
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${keyCounter}`} className="font-semibold text-zinc-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${keyCounter}`}
          className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[11px] text-zinc-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      parts.push(
        <em key={`i-${keyCounter}`} className="italic text-zinc-300">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

function FormattedOutput({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);

  return (
    <div className="space-y-2 text-xs leading-relaxed text-zinc-300">
      {lines.map((rawLine, index) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={`sp-${index}`} className="h-1" />;
        }

        if (line.startsWith('### ')) {
          return (
            <h4
              key={`h3-${index}`}
              className="pt-1.5 text-xs font-semibold text-zinc-100"
            >
              {renderInlineFormatting(line.slice(4))}
            </h4>
          );
        }

        if (line.startsWith('## ')) {
          return (
            <h3
              key={`h2-${index}`}
              className="border-b border-white/[0.08] pb-1 text-sm font-semibold text-zinc-100"
            >
              {renderInlineFormatting(line.slice(3))}
            </h3>
          );
        }

        if (line.startsWith('# ')) {
          return (
            <h3
              key={`h1-${index}`}
              className="border-b border-white/[0.08] pb-1 text-sm font-semibold text-zinc-100"
            >
              {renderInlineFormatting(line.slice(2))}
            </h3>
          );
        }

        if (line.startsWith('Subject:')) {
          return (
            <div
              key={`subj-${index}`}
              className="rounded-lg border border-white/[0.08] bg-zinc-900/70 px-2.5 py-1.5 font-medium text-zinc-100"
            >
              {renderInlineFormatting(line)}
            </div>
          );
        }

        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={`li-${index}`} className="flex items-start gap-2 pl-1">
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500"
                aria-hidden="true"
              />
              <span>
                {renderInlineFormatting(line.replace(/^[-*•]\s+/, ''))}
              </span>
            </div>
          );
        }

        if (/^\d+\.\s+/.test(line)) {
          const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
          return (
            <div key={`ol-${index}`} className="flex items-start gap-2 pl-1">
              <span className="font-mono text-[11px] font-semibold text-zinc-400 tabular-nums">
                {numMatch?.[1]}
              </span>
              <span>{renderInlineFormatting(numMatch?.[2] ?? line)}</span>
            </div>
          );
        }

        return <p key={`p-${index}`}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

function OutputCard({
  title,
  badgeText,
  variant,
  result,
}: {
  title: string;
  badgeText: string;
  variant: 'off' | 'on';
  result: CopilotResponse;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.output);
      setCopyError(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setCopyError(true);
      setTimeout(() => setCopyError(false), 2400);
    }
  };

  return (
    <article
      className={`flex flex-col overflow-hidden rounded-xl border ${
        variant === 'on'
          ? 'border-emerald-500/30 bg-zinc-900/70'
          : 'border-white/[0.08] bg-zinc-900/50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-2">
        <div className="flex items-center gap-2">
          {variant === 'on' ? (
            <Brain className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          ) : (
            <ShieldOff className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
          )}
          <span className="text-xs font-medium text-zinc-100">{title}</span>
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
              variant === 'on'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-white/[0.08] bg-white/[0.04] text-zinc-300'
            }`}
          >
            {badgeText}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-zinc-100"
          aria-label={`Copy ${title} to clipboard`}
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
              Copied
            </>
          ) : copyError ? (
            <span className="text-rose-300">Copy failed</span>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              Copy
            </>
          )}
        </button>
      </div>

      {/* Telemetry Pills */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] bg-zinc-950/50 px-3 py-1.5 text-[10px] text-zinc-400">
        <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-zinc-300">
          {result.telemetry.modelUsed}
        </span>
        <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-zinc-300">
          Hindsight: {result.telemetry.hindsightMode}
        </span>
        <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-zinc-300">
          Groq: {result.telemetry.groqMode}
        </span>
        <span className="inline-flex items-center gap-1 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-zinc-300 tabular-nums">
          <Timer className="h-2.5 w-2.5 text-zinc-400" aria-hidden="true" />
          {result.telemetry.latencyMs} ms
        </span>
        {variant === 'on' && (
          <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-zinc-300 tabular-nums">
            {result.recalledAccountFacts.length} facts ·{' '}
            {result.crossDealPatterns.length} patterns
          </span>
        )}
      </div>

      {result.telemetry.warnings && result.telemetry.warnings.length > 0 && (
        <div className="border-b border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
            <span>{result.telemetry.warnings[0]}</span>
          </div>
        </div>
      )}

      {/* Rendered Body */}
      <div className="pane-scroll max-h-[460px] overflow-y-auto p-3.5">
        <FormattedOutput content={result.output} />
      </div>
    </article>
  );
}

export default function CopilotPane({
  account,
  stageCallLimit,
  includePlaybook,
  onToggleIncludePlaybook,
  taskType,
  onChangeTaskType,
  memoryEnabled,
  onToggleMemory,
  prompt,
  onChangePrompt,
  onGenerateSingle,
  onCompareBeforeAfter,
  isGenerating,
  isComparing,
  singleResult,
  compareResults,
  isStale,
  errorMessage,
}: CopilotPaneProps) {
  const promptInputId = useId();
  const quickPrompts = buildDynamicQuickPrompts(account);
  const busy = isGenerating || isComparing;
  const isExample = account?.origin === 'example';

  const stageLabel = isExample
    ? stageCallLimit === 20
      ? 'Stage 20 · Full + Playbook'
      : `Stage ${stageCallLimit}`
    : 'All Logged Calls';

  return (
    <section
      aria-label="Deal Copilot and Before After Comparison"
      className="flex h-full min-h-0 flex-col bg-zinc-950"
    >
      {/* Workspace Header */}
      <div className="shrink-0 border-b border-white/[0.08] px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
              {account ? account.name : 'Deal Copilot'}
            </h2>
            <span className="sr-only">Deal Copilot</span>
            <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-zinc-300">
              {stageLabel}
            </span>
          </div>

          {/* Output Mode Tabs */}
          <div
            role="group"
            aria-label="Copilot Task Type"
            className="inline-flex rounded-lg border border-white/[0.08] bg-zinc-900/70 p-0.5"
          >
            <button
              type="button"
              aria-pressed={taskType === 'call_brief'}
              onClick={() => onChangeTaskType('call_brief')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                taskType === 'call_brief'
                  ? 'bg-white/[0.08] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Call Brief
            </button>
            <button
              type="button"
              aria-pressed={taskType === 'follow_up_email'}
              onClick={() => onChangeTaskType('follow_up_email')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                taskType === 'follow_up_email'
                  ? 'bg-white/[0.08] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Follow-Up Email
            </button>
          </div>
        </div>

        {/* Memory Mode Segmented Control */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
          <div
            role="group"
            aria-label="Hindsight Memory Mode"
            className="inline-flex flex-wrap items-center rounded-lg border border-white/[0.08] bg-zinc-900/70 p-0.5"
          >
            <button
              type="button"
              aria-pressed={!memoryEnabled && !compareResults}
              onClick={() => onToggleMemory(false)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                !memoryEnabled && !compareResults
                  ? 'bg-white/[0.08] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
              Memory OFF
            </button>
            <button
              type="button"
              aria-pressed={memoryEnabled && !compareResults}
              onClick={() => onToggleMemory(true)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                memoryEnabled && !compareResults
                  ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Brain className="h-3.5 w-3.5" aria-hidden="true" />
              Memory ON · Hindsight
            </button>
            <button
              type="button"
              onClick={onCompareBeforeAfter}
              disabled={busy || !account}
              aria-label="Compare Before vs. After"
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                compareResults || isComparing
                  ? 'bg-white/[0.08] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Columns2
                className={`h-3.5 w-3.5 ${isComparing ? 'animate-pulse' : ''}`}
                aria-hidden="true"
              />
              {isComparing ? 'Comparing...' : 'Compare Side-by-Side'}
            </button>
          </div>

          {!isExample && account && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-zinc-900/70 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
              <input
                type="checkbox"
                checked={includePlaybook}
                onChange={(e) => onToggleIncludePlaybook(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-white/20 bg-zinc-950 text-emerald-500 focus:ring-emerald-500"
              />
              <Globe2 className="h-3 w-3 text-zinc-400" aria-hidden="true" />
              Include Playbook
            </label>
          )}
        </div>

        {/* Focused Prompt Box */}
        <div className="mt-3 space-y-2">
          <div className="rounded-xl border border-white/[0.08] bg-zinc-900/70 p-2.5 transition-colors focus-within:border-emerald-500/50">
            <label htmlFor={promptInputId} className="sr-only">
              Custom Focus or Instruction
            </label>
            <textarea
              id={promptInputId}
              rows={2}
              value={prompt}
              onChange={(e) => onChangePrompt(e.target.value)}
              placeholder="Focus on specific objections, stakeholders, or closing terms (optional)..."
              className="w-full resize-none bg-transparent text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {quickPrompts.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onChangePrompt(chip)}
                    className="rounded-md border border-white/[0.08] bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onGenerateSingle}
                disabled={busy || !account}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {isGenerating
                  ? 'Generating...'
                  : `Generate ${taskType === 'call_brief' ? 'Call Brief' : 'Follow-Up Email'}`}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Results Area */}
      <div className="pane-scroll flex-1 space-y-3 overflow-y-auto p-5">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200"
          >
            {errorMessage}
          </div>
        )}

        {isStale && (singleResult || compareResults) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <span>
              Deal context updated after this output was generated.
            </span>
            <button
              type="button"
              onClick={compareResults ? onCompareBeforeAfter : onGenerateSingle}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Regenerate
            </button>
          </div>
        )}

        {compareResults ? (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <OutputCard
              title="Before: Stateless"
              badgeText="Memory OFF"
              variant="off"
              result={compareResults.off}
            />
            <OutputCard
              title="After: DealMemory"
              badgeText="Memory ON"
              variant="on"
              result={compareResults.on}
            />
          </div>
        ) : singleResult ? (
          <OutputCard
            title={
              singleResult.memoryEnabled
                ? 'DealMemory Output'
                : 'Stateless Output'
            }
            badgeText={singleResult.memoryEnabled ? 'Memory ON' : 'Memory OFF'}
            variant={singleResult.memoryEnabled ? 'on' : 'off'}
            result={singleResult}
          />
        ) : (
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-zinc-900/40 px-6 py-12 text-center">
            <Columns2 className="h-5 w-5 text-zinc-500" aria-hidden="true" />
            <h3 className="mt-2.5 text-xs font-medium text-zinc-200">
              Generate a brief or compare Memory OFF vs. ON
            </h3>
            <p className="mt-1 max-w-sm text-xs text-zinc-400">
              Choose an output mode above and click Generate Call Brief or Compare Side-by-Side.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
