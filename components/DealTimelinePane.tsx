'use client';

import React, { useEffect, useId, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  HardDrive,
  Lock,
  MessageSquarePlus,
  PhoneCall,
  Plus,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import type { StagePreset } from '@/components/TopBar';
import { CATEGORY_LABELS } from '@/lib/format';
import type {
  AccountId,
  CallNote,
  DealAccount,
  DealObjection,
  ExtractCallResponse,
  ObjectionStatus,
  Stakeholder,
  SyncStatus,
} from '@/types/deal';

interface DealTimelinePaneProps {
  accounts: DealAccount[];
  archivedCount: number;
  includeArchived: boolean;
  onToggleIncludeArchived: () => void;
  selectedAccountId: AccountId;
  onSelectAccount: (id: AccountId) => void;
  stageCallLimit: StagePreset;
  onOpenNewDealModal: () => void;
  onToggleArchiveAccount: (account: DealAccount) => Promise<void> | void;
  onCallLogged: (payload: {
    account: DealAccount;
    call: CallNote;
    hindsightMode: string;
    promotedToPlaybook: boolean;
    warnings?: string[];
  }) => Promise<void> | void;
  onObjectionUpdated: (payload: {
    account: DealAccount;
    objection: DealObjection;
    syncStatus: SyncStatus;
    warnings?: string[];
  }) => Promise<void> | void;
}

const STANCE_STYLES: Record<
  Stakeholder['stance'],
  { label: string; cls: string }
> = {
  champion: {
    label: 'Champion',
    cls: 'border-white/[0.08] bg-white/[0.04] text-zinc-300',
  },
  neutral: {
    label: 'Neutral',
    cls: 'border-white/[0.08] bg-white/[0.04] text-zinc-300',
  },
  skeptic: {
    label: 'Skeptic',
    cls: 'border-white/[0.08] bg-white/[0.04] text-zinc-300',
  },
  blocker: {
    label: 'Blocker',
    cls: 'border-white/[0.08] bg-white/[0.04] text-zinc-300',
  },
};

const OBJECTION_STATUS_STYLES: Record<
  DealObjection['status'],
  { label: string; cls: string }
> = {
  open: {
    label: 'Open',
    cls: 'border-white/[0.08] bg-white/[0.04] text-zinc-300',
  },
  mitigated: {
    label: 'Mitigated',
    cls: 'border-white/[0.08] bg-white/[0.04] text-zinc-300',
  },
  closed: {
    label: 'Closed',
    cls: 'border-white/[0.08] bg-white/[0.04] text-zinc-400',
  },
};

function renderCallSyncBadge(call: CallNote) {
  const status: SyncStatus =
    call.syncStatus ??
    (call.retainedToHindsight ? 'synced_live' : 'fallback_only');

  if (status === 'synced_live') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
        <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
        Synced
      </span>
    );
  }
  if (status === 'pending_live') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300"
        title={call.lastSyncError ?? 'Queued for Hindsight sync'}
      >
        <Clock className="h-2.5 w-2.5" aria-hidden="true" />
        Pending Sync
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
      <HardDrive className="h-2.5 w-2.5" aria-hidden="true" />
      Local Only
    </span>
  );
}

export default function DealTimelinePane({
  accounts,
  archivedCount,
  includeArchived,
  onToggleIncludeArchived,
  selectedAccountId,
  onSelectAccount,
  stageCallLimit,
  onOpenNewDealModal,
  onToggleArchiveAccount,
  onCallLogged,
  onObjectionUpdated,
}: DealTimelinePaneProps) {
  const formIdPrefix = useId();
  const activeAccount =
    accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [railTab, setRailTab] = useState<'brief' | 'timeline'>('brief');
  const [entryTab, setEntryTab] = useState<'form' | 'transcript'>('form');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [updatingObjectionId, setUpdatingObjectionId] = useState<string | null>(
    null
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [objectionError, setObjectionError] = useState<string | null>(null);
  const [extractInfo, setExtractInfo] = useState<{
    mode: string;
    modelUsed: string;
    warnings: string[];
  } | null>(null);

  const [rawText, setRawText] = useState('');
  const [savedTranscript, setSavedTranscript] = useState<string | undefined>(
    undefined
  );
  const [clientRequestId, setClientRequestId] = useState<string>(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}`
  );

  const [title, setTitle] = useState('');
  const [stakeholderName, setStakeholderName] = useState('');
  const [stakeholderRole, setStakeholderRole] = useState('');
  const [summary, setSummary] = useState('');
  const [outcome, setOutcome] = useState('');
  const [pricingDiscussed, setPricingDiscussed] = useState('');
  const [objectionRaised, setObjectionRaised] = useState('');
  const [objectionCategory, setObjectionCategory] =
    useState<DealObjection['category']>('procurement_legal');
  const [tacticUsed, setTacticUsed] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [resolvesObjectionId, setResolvesObjectionId] = useState('');
  const [resolutionStatus, setResolutionStatus] =
    useState<ObjectionStatus>('closed');
  const [promoteToPlaybook, setPromoteToPlaybook] = useState(false);

  const [editingTacticObjId, setEditingTacticObjId] = useState<string | null>(
    null
  );
  const [inlineTacticDraft, setInlineTacticDraft] = useState('');

  const regenerateRequestId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      setClientRequestId(crypto.randomUUID());
    } else {
      setClientRequestId(`${Date.now()}-${Math.random()}`);
    }
  };

  const resetForm = () => {
    setRawText('');
    setSavedTranscript(undefined);
    setTitle('');
    setStakeholderName('');
    setStakeholderRole('');
    setSummary('');
    setOutcome('');
    setPricingDiscussed('');
    setObjectionRaised('');
    setObjectionCategory('procurement_legal');
    setTacticUsed('');
    setNextStep('');
    setResolvesObjectionId('');
    setResolutionStatus('closed');
    setPromoteToPlaybook(false);
    setExtractInfo(null);
    setFormError(null);
    regenerateRequestId();
  };

  useEffect(() => {
    setRawText('');
    setSavedTranscript(undefined);
    setTitle('');
    setStakeholderName('');
    setStakeholderRole('');
    setSummary('');
    setOutcome('');
    setPricingDiscussed('');
    setObjectionRaised('');
    setObjectionCategory('procurement_legal');
    setTacticUsed('');
    setNextStep('');
    setResolvesObjectionId('');
    setResolutionStatus('closed');
    setPromoteToPlaybook(false);
    setExtractInfo(null);
    setFormError(null);
    setObjectionError(null);
    setEditingTacticObjId(null);
    setInlineTacticDraft('');
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      setClientRequestId(crypto.randomUUID());
    } else {
      setClientRequestId(`${Date.now()}-${Math.random()}`);
    }
  }, [selectedAccountId]);

  const fillSampleCall = () => {
    if (!activeAccount) return;
    const primary =
      activeAccount.stakeholders.find((s) => s.stance === 'blocker') ??
      activeAccount.stakeholders[0];
    const buyerName = primary?.name ?? 'Alex Rivera';
    const buyerRole = primary?.role ?? 'VP Finance';

    if (entryTab === 'transcript') {
      const sampleTranscript = [
        `${buyerName} (${buyerRole}): Before we sign off on ${activeAccount.dealValueArr}, we need written SLA credit protection and a clear 30-day implementation milestone plan.`,
        `AE: We can attach our pre-approved SLA addendum paired with a 2-week phased onboarding checklist so your team stays on track for ${activeAccount.targetCloseQuarter}.`,
        `${buyerName} (${buyerRole}): That works for commercial review. Send the DocuSign order form and SLA addendum after this call.`,
      ].join('\n');
      setRawText(sampleTranscript);
      setExtractInfo(null);
      setFormError(null);
      return;
    }

    setTitle('Executive Alignment & Blocker Resolution Check-In');
    setStakeholderName(buyerName);
    setStakeholderRole(buyerRole);
    setSummary(
      `Walked ${buyerName} through targeted resolution brief, confirmed deployment timeline, and aligned on commercial terms.`
    );
    setPricingDiscussed(`${activeAccount.dealValueArr} annual commitment`);
    setObjectionRaised(
      'Requested written SLA credit protection and 30-day implementation milestone guarantee.'
    );
    setObjectionCategory('procurement_legal');
    setTacticUsed(
      'Provided pre-approved SLA addendum paired with 2-week phased onboarding checklist.'
    );
    setOutcome('Stakeholder cleared commercial review pending final signature.');
    setNextStep('Send DocuSign order form for target quarter close.');
    setResolvesObjectionId('');
    setPromoteToPlaybook(true);
    setExtractInfo(null);
    setFormError(null);
    regenerateRequestId();
  };

  const handleExtractTranscript = async () => {
    if (!activeAccount) return;
    if (!rawText.trim()) {
      setFormError('Paste raw call notes or a transcript before extracting.');
      return;
    }
    if (rawText.length > 35000) {
      setFormError('Raw transcript exceeds the 35,000-character limit.');
      return;
    }

    setIsExtracting(true);
    setFormError(null);
    setExtractInfo(null);

    try {
      const response = await fetch('/api/calls/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: activeAccount.id,
          rawText,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setFormError(data.error ?? 'Failed to extract fields from transcript.');
        return;
      }

      const extracted = data as ExtractCallResponse;
      const d = extracted.draft;
      setTitle(d.title);
      setStakeholderName(d.stakeholderName);
      setStakeholderRole(d.stakeholderRole);
      setSummary(d.summary);
      setPricingDiscussed(d.pricingDiscussed ?? '');
      setObjectionRaised(d.objectionRaised ?? '');
      if (d.objectionCategory) {
        setObjectionCategory(d.objectionCategory);
      }
      setTacticUsed(d.tacticUsed ?? '');
      setOutcome(d.outcome);
      setNextStep(d.nextStep ?? '');
      setResolvesObjectionId(d.resolvesObjectionId ?? '');
      if (d.suggestedObjectionStatus) {
        setResolutionStatus(d.suggestedObjectionStatus);
      }

      // UI Review Gate: default promoteToPlaybook to false on extracted drafts
      // so users explicitly review and opt in before promoting to playbook-global
      setPromoteToPlaybook(false);

      setSavedTranscript(rawText.trim());
      setExtractInfo({
        mode: extracted.extractionMode,
        modelUsed: extracted.modelUsed,
        warnings: extracted.warnings,
      });
      setEntryTab('form');
      regenerateRequestId();
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Network error while extracting transcript.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeAccount) return;

    if (
      !title.trim() ||
      !stakeholderName.trim() ||
      !stakeholderRole.trim() ||
      !summary.trim() ||
      !outcome.trim()
    ) {
      setFormError(
        'Please complete Title, Stakeholder Name, Role, Summary, and Outcome.'
      );
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const response = await fetch('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: activeAccount.id,
          title: title.trim(),
          stakeholderName: stakeholderName.trim(),
          stakeholderRole: stakeholderRole.trim(),
          summary: summary.trim(),
          outcome: outcome.trim(),
          pricingDiscussed: pricingDiscussed.trim() || undefined,
          objectionRaised: objectionRaised.trim() || undefined,
          objectionCategory: objectionRaised.trim()
            ? objectionCategory
            : undefined,
          tacticUsed: tacticUsed.trim() || undefined,
          nextStep: nextStep.trim() || undefined,
          promoteToPlaybook,
          rawTranscript: savedTranscript,
          clientRequestId,
          resolvesObjectionId: resolvesObjectionId || undefined,
          resolutionStatus: resolvesObjectionId ? resolutionStatus : undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setFormError(data.error ?? 'Failed to log call note.');
        return;
      }

      const promoted = Boolean(promoteToPlaybook && tacticUsed.trim());

      await onCallLogged({
        account: data.account,
        call: data.call,
        hindsightMode: data.hindsightMode ?? 'fallback',
        promotedToPlaybook: promoted,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
      });

      resetForm();
      setIsFormOpen(false);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Network error while saving call note.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePatchObjectionStatus = async (
    obj: DealObjection,
    nextStatus: ObjectionStatus,
    tactic?: string,
    callNumber?: number
  ) => {
    if (!activeAccount) return;
    setUpdatingObjectionId(obj.id);
    setObjectionError(null);
    try {
      const bodyPayload: {
        status: ObjectionStatus;
        resolutionTactic?: string;
        callNumber?: number;
      } = {
        status: nextStatus,
      };
      if (tactic !== undefined) {
        bodyPayload.resolutionTactic = tactic.trim();
      }
      if (callNumber !== undefined) {
        bodyPayload.callNumber = callNumber;
      }

      const response = await fetch(
        `/api/accounts/${encodeURIComponent(
          activeAccount.id
        )}/objections/${encodeURIComponent(obj.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        setObjectionError(data.error ?? 'Failed to update objection status.');
        return;
      }

      setEditingTacticObjId(null);
      setInlineTacticDraft('');
      await onObjectionUpdated({
        account: data.account,
        objection: data.objection,
        syncStatus: data.syncStatus,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
      });
    } catch (error) {
      setObjectionError(
        error instanceof Error
          ? error.message
          : 'Network error while updating objection.'
      );
    } finally {
      setUpdatingObjectionId(null);
    }
  };

  if (!activeAccount) {
    return (
      <section className="flex flex-col rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
        <p className="text-sm text-slate-400">Loading deal accounts...</p>
      </section>
    );
  }

  const isUserDeal = activeAccount.origin === 'user';
  const effectiveStageLimit =
    isUserDeal || stageCallLimit >= 20
      ? Number.POSITIVE_INFINITY
      : stageCallLimit;

  const activeCallsCount = activeAccount.calls.filter(
    (c) => c.callNumber <= effectiveStageLimit
  ).length;

  const userDeals = accounts.filter((a) => a.origin === 'user');
  const exampleDeals = accounts.filter((a) => a.origin === 'example');
  const activeObjectionsForSelect = activeAccount.objections.filter(
    (o) => o.status !== 'closed'
  );

  const renderAccountRow = (account: DealAccount) => {
    const selected = account.id === activeAccount.id;
    return (
      <button
        key={account.id}
        type="button"
        role="tab"
        aria-selected={selected}
        onClick={() => onSelectAccount(account.id)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left transition-colors ${
          selected
            ? 'border-emerald-500/40 bg-emerald-500/10'
            : 'border-white/[0.08] bg-zinc-900/60 hover:bg-zinc-900'
        } ${account.archived ? 'opacity-65' : ''}`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              className={`truncate text-xs font-semibold ${
                selected ? 'text-white' : 'text-slate-200'
              }`}
            >
              {account.name}
            </span>
            {account.archived && (
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-400">
                Archived
              </span>
            )}
          </div>
          <p className="truncate text-[10px] text-slate-400">
            {account.industry} · {account.calls.length} call
            {account.calls.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[11px] font-medium text-zinc-200 tabular-nums">
            {account.dealValueArr}
          </div>
          <div className="text-[10px] text-zinc-500 tabular-nums">
            {account.targetCloseQuarter}
          </div>
        </div>
      </button>
    );
  };

  return (
    <section
      aria-label="Deal and Timeline"
      className="flex h-full min-h-0 flex-col bg-transparent"
    >
      {/* Pane Header & Grouped Switcher */}
      <div className="shrink-0 border-b border-white/[0.08] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <h2 className="text-xs font-semibold tracking-tight text-zinc-100">
              Deal &amp; Timeline
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            {archivedCount > 0 && (
              <button
                type="button"
                onClick={onToggleIncludeArchived}
                className={`rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${
                  includeArchived
                    ? 'border-white/[0.15] bg-white/[0.08] text-zinc-200'
                    : 'border-white/[0.08] bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {includeArchived
                  ? 'Hide Archived'
                  : `Archived (${archivedCount})`}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewDealModal}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-zinc-100"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              New Deal
            </button>
          </div>
        </div>

        {/* Grouped Account Switcher */}
        <div
          role="tablist"
          aria-label="Select Deal Account"
          className="pane-scroll mt-2.5 max-h-[260px] space-y-2 overflow-y-auto pr-0.5"
        >
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-emerald-300/90">
              <span>Your Deals ({userDeals.length})</span>
            </div>
            {userDeals.length === 0 ? (
              <button
                type="button"
                onClick={onOpenNewDealModal}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-3 py-2 text-[11px] text-slate-400 transition-colors hover:border-sky-500/40 hover:text-sky-300"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                Create your first custom deal account
              </button>
            ) : (
              <div className="space-y-1.5">{userDeals.map(renderAccountRow)}</div>
            )}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-300">
              <span>Example Deals ({exampleDeals.length})</span>
            </div>
            <div className="space-y-1">
              {exampleDeals.map(renderAccountRow)}
            </div>
          </div>
        </div>
      </div>

      {/* Segmented Rail Tabs */}
      <div className="shrink-0 border-b border-white/[0.08] px-4 py-2">
        <div
          role="tablist"
          aria-label="Account sections"
          className="grid grid-cols-2 rounded-lg border border-white/[0.08] bg-zinc-950/60 p-0.5 text-[11px] font-medium"
        >
          <button
            type="button"
            role="tab"
            aria-selected={railTab === 'brief'}
            onClick={() => setRailTab('brief')}
            className={`rounded-md px-2.5 py-1.5 transition-colors ${
              railTab === 'brief'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Brief &amp; Stakeholders
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={railTab === 'timeline'}
            onClick={() => setRailTab('timeline')}
            className={`rounded-md px-2.5 py-1.5 transition-colors ${
              railTab === 'timeline'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Call Timeline ({activeCallsCount})
          </button>
        </div>
      </div>

      {/* Scrollable Account Details */}
      <div className="pane-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {railTab === 'brief' && (
          <>
        {/* Account Overview */}
        <div className="rounded-xl border border-white/[0.08] bg-zinc-900/60 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-zinc-300">
                  {activeAccount.stage}
                </span>
                <span
                  className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                    isUserDeal
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-white/[0.08] bg-white/[0.04] text-zinc-400'
                  }`}
                >
                  {isUserDeal ? 'Your Deal' : 'Example'}
                </span>
              </div>
            </div>
            {isUserDeal && (
              <button
                type="button"
                onClick={() => onToggleArchiveAccount(activeAccount)}
                title={
                  activeAccount.archived
                    ? 'Restore deal to active list'
                    : 'Archive deal from active list'
                }
                className="shrink-0 rounded-lg border border-white/[0.08] bg-zinc-900 p-1.5 text-zinc-400 transition-colors hover:border-white/[0.15] hover:text-zinc-200"
                aria-label={
                  activeAccount.archived
                    ? `Restore ${activeAccount.name}`
                    : `Archive ${activeAccount.name}`
                }
              >
                {activeAccount.archived ? (
                  <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-300">
            {activeAccount.summary}
          </p>
        </div>

        {/* Stakeholders */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
              <Users className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              Stakeholders ({activeAccount.stakeholders.length})
            </h3>
          </div>
          {activeAccount.stakeholders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-2.5 text-[11px] text-slate-400">
              Stakeholders are added automatically as you log or extract calls.
            </p>
          ) : (
            <div className="space-y-2">
              {activeAccount.stakeholders.map((person) => {
                const stanceStyle = STANCE_STYLES[person.stance];
                return (
                  <div
                    key={person.id}
                    className="rounded-xl border border-slate-800/80 bg-slate-900/55 p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <UserCheck
                          className="h-3.5 w-3.5 text-slate-400"
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold text-slate-100">
                          {person.name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          · {person.role}
                        </span>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${stanceStyle.cls}`}
                      >
                        {stanceStyle.label}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
                      <span className="font-medium text-slate-300">
                        Prefers:
                      </span>{' '}
                      {person.communicationPreference}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Objections Tracker */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <ShieldAlert
                className="h-3.5 w-3.5 text-amber-400"
                aria-hidden="true"
              />
              Objections Tracker ({activeAccount.objections.length})
            </h3>
          </div>
          {objectionError && (
            <div
              role="alert"
              className="mb-2 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-200"
            >
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400"
                aria-hidden="true"
              />
              <span>{objectionError}</span>
            </div>
          )}
          {activeAccount.objections.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-2.5 text-[11px] text-slate-400">
              No objections logged yet. Track objections when logging a call.
            </p>
          ) : (
            <div className="space-y-2">
              {activeAccount.objections.map((obj) => {
                const isFuture = obj.raisedInCallNumber > effectiveStageLimit;
                const isClosedAtStage =
                  obj.status === 'closed' &&
                  (obj.closedInCallNumber ?? 999) <= effectiveStageLimit;
                const isMitigatedAtStage =
                  obj.status === 'mitigated' &&
                  (obj.mitigatedInCallNumber ?? obj.raisedInCallNumber) <=
                    effectiveStageLimit;
                const effectiveStatus: DealObjection['status'] =
                  obj.status === 'closed' && !isClosedAtStage
                    ? 'open'
                    : obj.status === 'mitigated' && !isMitigatedAtStage
                      ? 'open'
                      : obj.status;
                const statusMeta = OBJECTION_STATUS_STYLES[effectiveStatus];
                const isBusyObj = updatingObjectionId === obj.id;
                const showTacticEditor = editingTacticObjId === obj.id;

                return (
                  <div
                    key={obj.id}
                    className={`rounded-xl border p-2.5 transition-opacity ${
                      isFuture
                        ? 'border-slate-800/60 bg-slate-900/25 opacity-55'
                        : 'border-slate-800/90 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                            {CATEGORY_LABELS[obj.category]}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            Call #{obj.raisedInCallNumber} · {obj.raisedBy}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-slate-100">
                          {obj.title}
                        </p>
                      </div>
                      {isFuture ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-400">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          Call {obj.raisedInCallNumber}
                        </span>
                      ) : (
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${statusMeta.cls}`}
                        >
                          {statusMeta.label}
                        </span>
                      )}
                    </div>

                    {!isFuture &&
                      obj.resolutionTactic &&
                      (effectiveStatus !== 'open' ||
                        effectiveStageLimit >= activeAccount.calls.length) && (
                        <p className="mt-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2 py-1 text-[11px] leading-snug text-emerald-200/90">
                          <span className="font-semibold text-emerald-300">
                            Resolution tactic:
                          </span>{' '}
                          {obj.resolutionTactic}
                        </p>
                      )}

                    {!isFuture && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800/70 pt-2">
                        <div
                          role="group"
                          aria-label={`Update status for ${obj.title}`}
                          className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5"
                        >
                          {(['open', 'mitigated', 'closed'] as const).map(
                            (st) => {
                              const activeBtn = effectiveStatus === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={isBusyObj}
                                  onClick={() =>
                                    handlePatchObjectionStatus(
                                      obj,
                                      st,
                                      undefined,
                                      !isUserDeal &&
                                        effectiveStageLimit <
                                          activeAccount.calls.length
                                        ? effectiveStageLimit
                                        : undefined
                                    )
                                  }
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold capitalize transition-colors ${
                                    activeBtn
                                      ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
                                      : 'text-slate-400 hover:text-slate-200'
                                  } disabled:opacity-50`}
                                >
                                  {st}
                                </button>
                              );
                            }
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (showTacticEditor) {
                              setEditingTacticObjId(null);
                              setInlineTacticDraft('');
                            } else {
                              setEditingTacticObjId(obj.id);
                              setInlineTacticDraft(obj.resolutionTactic ?? '');
                            }
                          }}
                          className="text-[10px] font-medium text-sky-300 hover:underline"
                        >
                          {showTacticEditor ? 'Cancel' : '+ Resolution note'}
                        </button>
                      </div>
                    )}

                    {!isFuture && showTacticEditor && (
                      <div className="mt-2 flex gap-1.5">
                        <input
                          type="text"
                          value={inlineTacticDraft}
                          onChange={(e) => setInlineTacticDraft(e.target.value)}
                          placeholder="Note resolution tactic..."
                          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusyObj}
                          onClick={() =>
                            handlePatchObjectionStatus(
                              obj,
                              effectiveStatus === 'open' &&
                                inlineTacticDraft.trim().length > 0
                                ? 'mitigated'
                                : effectiveStatus,
                              inlineTacticDraft,
                              !isUserDeal &&
                                effectiveStageLimit < activeAccount.calls.length
                                ? effectiveStageLimit
                                : undefined
                            )
                          }
                          className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30"
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
          </>
        )}

        {railTab === 'timeline' && (
          <>
        {/* Log New Call Note / Transcript Extraction */}
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/20">
          <button
            type="button"
            aria-expanded={isFormOpen}
            onClick={() => setIsFormOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/10"
          >
            <span className="flex items-center gap-2">
              <MessageSquarePlus
                className="h-4 w-4 text-sky-400"
                aria-hidden="true"
              />
              Log Call or Paste Transcript
            </span>
            {isFormOpen ? (
              <ChevronUp className="h-4 w-4 text-sky-400" aria-hidden="true" />
            ) : (
              <ChevronDown
                className="h-4 w-4 text-sky-400"
                aria-hidden="true"
              />
            )}
          </button>

          {isFormOpen && (
            <div className="border-t border-sky-500/20 p-3">
              {/* Entry Mode Tabs */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Call entry mode"
                  className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={entryTab === 'form'}
                    onClick={() => setEntryTab('form')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                      entryTab === 'form'
                        ? 'bg-sky-500/20 text-sky-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Structured Review
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={entryTab === 'transcript'}
                    onClick={() => setEntryTab('transcript')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                      entryTab === 'transcript'
                        ? 'bg-indigo-500/20 text-indigo-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    Paste Transcript
                  </button>
                </div>

                <button
                  type="button"
                  onClick={fillSampleCall}
                  className="inline-flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300 hover:bg-sky-500/20"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Fill sample
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="mb-2.5 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-200"
                >
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400"
                    aria-hidden="true"
                  />
                  <span>{formError}</span>
                </div>
              )}

              {extractInfo && (
                <div className="mb-2.5 rounded-lg border border-indigo-500/40 bg-indigo-950/30 px-2.5 py-2 text-[11px] text-indigo-200">
                  <div className="font-semibold">
                    Draft extracted ({extractInfo.mode} · {extractInfo.modelUsed})
                    — review &amp; edit before saving.
                  </div>
                  {extractInfo.warnings.length > 0 && (
                    <p className="mt-1 text-amber-300">
                      {extractInfo.warnings[0]}
                    </p>
                  )}
                </div>
              )}

              {entryTab === 'transcript' ? (
                <div className="space-y-2.5">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <label
                        htmlFor={`${formIdPrefix}-rawTranscript`}
                        className="font-medium text-slate-300"
                      >
                        Raw Meeting Notes / Transcript
                      </label>
                      <span className="text-slate-400 tabular-nums">
                        {rawText.length.toLocaleString()} / 35,000 chars
                      </span>
                    </div>
                    <textarea
                      id={`${formIdPrefix}-rawTranscript`}
                      rows={7}
                      value={rawText}
                      onChange={(e) => setRawText(e.target.value)}
                      placeholder="Paste Zoom/Gong transcript or rough call notes (e.g. Jordan Lee (CISO): We need SOC2 bridge letter before Friday...)"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Raw text stays archived locally on disk; only the structured
                    digest is retained to Hindsight.
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEntryTab('form')}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                    >
                      Back to Form
                    </button>
                    <button
                      type="button"
                      onClick={handleExtractTranscript}
                      disabled={isExtracting}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {isExtracting ? 'Extracting Fields...' : 'Extract Fields'}
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="space-y-2.5"
                  noValidate
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      Appends Call #{activeAccount.calls.length + 1} to{' '}
                      <span className="font-mono text-sky-300">
                        deal-{activeAccount.id}
                      </span>
                    </span>
                    {savedTranscript && (
                      <span className="rounded border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] text-indigo-300">
                        Transcript attached locally
                      </span>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor={`${formIdPrefix}-title`}
                      className="mb-1 block text-[11px] font-medium text-slate-300"
                    >
                      Call Title *
                    </label>
                    <input
                      id={`${formIdPrefix}-title`}
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Final Legal Redline & Procurement Sign-Off"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-stakeholderName`}
                        className="mb-1 block text-[11px] font-medium text-slate-300"
                      >
                        Stakeholder Name *
                      </label>
                      <input
                        id={`${formIdPrefix}-stakeholderName`}
                        type="text"
                        required
                        value={stakeholderName}
                        onChange={(e) => setStakeholderName(e.target.value)}
                        placeholder="e.g. Maya Lin"
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-stakeholderRole`}
                        className="mb-1 block text-[11px] font-medium text-slate-300"
                      >
                        Stakeholder Role *
                      </label>
                      <input
                        id={`${formIdPrefix}-stakeholderRole`}
                        type="text"
                        required
                        value={stakeholderRole}
                        onChange={(e) => setStakeholderRole(e.target.value)}
                        placeholder="e.g. CFO"
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`${formIdPrefix}-summary`}
                      className="mb-1 block text-[11px] font-medium text-slate-300"
                    >
                      Call Summary *
                    </label>
                    <textarea
                      id={`${formIdPrefix}-summary`}
                      rows={2}
                      required
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      placeholder="Key topics discussed, concerns raised, and buyer signals..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-pricing`}
                        className="mb-1 block text-[11px] font-medium text-slate-300"
                      >
                        Pricing Discussed (optional)
                      </label>
                      <input
                        id={`${formIdPrefix}-pricing`}
                        type="text"
                        value={pricingDiscussed}
                        onChange={(e) => setPricingDiscussed(e.target.value)}
                        placeholder="e.g. $180k ARR, 2-phase ramp"
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-category`}
                        className="mb-1 block text-[11px] font-medium text-slate-300"
                      >
                        Objection Category
                      </label>
                      <select
                        id={`${formIdPrefix}-category`}
                        value={objectionCategory}
                        onChange={(e) =>
                          setObjectionCategory(
                            e.target.value as DealObjection['category']
                          )
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                      >
                        <option value="security_compliance">
                          Security &amp; Compliance
                        </option>
                        <option value="pricing_budget">
                          Pricing &amp; Budget
                        </option>
                        <option value="integration">Integration</option>
                        <option value="procurement_legal">
                          Procurement &amp; Legal
                        </option>
                        <option value="timeline">Timeline</option>
                      </select>
                    </div>
                  </div>

                  {activeObjectionsForSelect.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-2 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`${formIdPrefix}-resolves`}
                          className="mb-1 block text-[10px] font-medium text-slate-300"
                        >
                          Updates Existing Objection (optional)
                        </label>
                        <select
                          id={`${formIdPrefix}-resolves`}
                          value={resolvesObjectionId}
                          onChange={(e) =>
                            setResolvesObjectionId(e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100 focus:border-sky-400 focus:outline-none"
                        >
                          <option value="">
                            None (or log new objection below)
                          </option>
                          {activeObjectionsForSelect.map((o) => (
                            <option key={o.id} value={o.id}>
                              [{o.status}] {o.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      {resolvesObjectionId && (
                        <div>
                          <label
                            htmlFor={`${formIdPrefix}-resStatus`}
                            className="mb-1 block text-[10px] font-medium text-slate-300"
                          >
                            New Status
                          </label>
                          <select
                            id={`${formIdPrefix}-resStatus`}
                            value={resolutionStatus}
                            onChange={(e) =>
                              setResolutionStatus(
                                e.target.value as ObjectionStatus
                              )
                            }
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100 focus:border-sky-400 focus:outline-none"
                          >
                            <option value="mitigated">Mitigated</option>
                            <option value="closed">Closed</option>
                            <option value="open">Open</option>
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor={`${formIdPrefix}-objection`}
                      className="mb-1 block text-[11px] font-medium text-slate-300"
                    >
                      New Objection Raised (optional)
                    </label>
                    <input
                      id={`${formIdPrefix}-objection`}
                      type="text"
                      value={objectionRaised}
                      onChange={(e) => setObjectionRaised(e.target.value)}
                      placeholder="Specific objection or blocker voiced..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`${formIdPrefix}-tactic`}
                      className="mb-1 block text-[11px] font-medium text-slate-300"
                    >
                      Tactic Used (optional)
                    </label>
                    <input
                      id={`${formIdPrefix}-tactic`}
                      type="text"
                      value={tacticUsed}
                      onChange={(e) => setTacticUsed(e.target.value)}
                      placeholder="What tactic or artifact was used to address it?"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-outcome`}
                        className="mb-1 block text-[11px] font-medium text-slate-300"
                      >
                        Outcome *
                      </label>
                      <input
                        id={`${formIdPrefix}-outcome`}
                        type="text"
                        required
                        value={outcome}
                        onChange={(e) => setOutcome(e.target.value)}
                        placeholder="e.g. Legal approved 2x cap"
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-nextStep`}
                        className="mb-1 block text-[11px] font-medium text-slate-300"
                      >
                        Next Step (optional)
                      </label>
                      <input
                        id={`${formIdPrefix}-nextStep`}
                        type="text"
                        value={nextStep}
                        onChange={(e) => setNextStep(e.target.value)}
                        placeholder="e.g. Send signature packet"
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <label
                    htmlFor={`${formIdPrefix}-promote`}
                    className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-800 bg-slate-900/80 p-2 text-xs text-slate-300"
                  >
                    <input
                      id={`${formIdPrefix}-promote`}
                      type="checkbox"
                      checked={promoteToPlaybook}
                      onChange={(e) => setPromoteToPlaybook(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 text-sky-500 focus:ring-sky-500"
                    />
                    <span>
                      Anonymize &amp; promote tactic to{' '}
                      <span className="font-mono text-[11px] text-emerald-300">
                        playbook-global
                      </span>
                    </span>
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsFormOpen(false)}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSubmitting ? 'Retaining Call...' : 'Save & Retain Call'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Chronological Call History */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <PhoneCall
                className="h-3.5 w-3.5 text-sky-400"
                aria-hidden="true"
              />
              Chronological Call History
            </h3>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {isUserDeal
                ? `${activeAccount.calls.length} logged`
                : `${activeCallsCount} / ${activeAccount.calls.length} active at Call ${stageCallLimit}`}
            </span>
          </div>

          {activeAccount.calls.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-3 text-center text-xs text-slate-400">
              No calls logged for {activeAccount.name} yet. Click{' '}
              <strong className="text-sky-300">
                Log Call or Paste Transcript
              </strong>{' '}
              above to record Call #1.
            </div>
          ) : (
            <ol className="space-y-2.5">
              {activeAccount.calls.map((call) => {
                const isLocked = call.callNumber > effectiveStageLimit;
                return (
                  <li
                    key={call.id}
                    className={`relative rounded-xl border p-3 transition-all ${
                      isLocked
                        ? 'border-slate-800/60 bg-slate-900/25 opacity-50'
                        : 'border-slate-800 bg-slate-900/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-5 items-center rounded-md px-1.5 font-mono text-[11px] font-semibold tabular-nums ${
                            isLocked
                              ? 'bg-slate-800 text-slate-400'
                              : 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/30'
                          }`}
                        >
                          Call #{call.callNumber}
                        </span>
                        <span className="flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                          <Calendar className="h-3 w-3" aria-hidden="true" />
                          {call.date}
                        </span>
                      </div>

                      {isLocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          Future (locked)
                        </span>
                      ) : (
                        renderCallSyncBadge(call)
                      )}
                    </div>

                    <h4 className="mt-1.5 text-xs font-semibold text-slate-100">
                      {call.title}
                    </h4>
                    <p className="text-[11px] text-sky-300/90">
                      {call.stakeholderName} ({call.stakeholderRole})
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      {call.summary}
                    </p>

                    {(call.pricingDiscussed ||
                      call.objectionRaised ||
                      call.tacticUsed) && (
                      <div className="mt-2 space-y-1 border-t border-slate-800/80 pt-2 text-[11px]">
                        {call.pricingDiscussed && (
                          <p className="text-slate-300">
                            <span className="font-semibold text-slate-200">
                              Pricing:
                            </span>{' '}
                            {call.pricingDiscussed}
                          </p>
                        )}
                        {call.objectionRaised && (
                          <p className="text-amber-200/90">
                            <span className="font-semibold text-amber-300">
                              Objection:
                            </span>{' '}
                            {call.objectionRaised}
                          </p>
                        )}
                        {call.tacticUsed && (
                          <p className="text-emerald-200/90">
                            <span className="font-semibold text-emerald-300">
                              Tactic:
                            </span>{' '}
                            {call.tacticUsed}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="mt-2 rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-slate-300">
                      <span className="font-semibold text-slate-200">
                        Outcome:
                      </span>{' '}
                      {call.outcome}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
          </>
        )}
      </div>
    </section>
  );
}
