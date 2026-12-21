'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  X,
} from 'lucide-react';
import AccountModal from '@/components/AccountModal';
import CopilotPane from '@/components/CopilotPane';
import DealTimelinePane from '@/components/DealTimelinePane';
import RecallInspectorPane from '@/components/RecallInspectorPane';
import TopBar, {
  type HealthStatus,
  type StagePreset,
} from '@/components/TopBar';
import type {
  AccountId,
  CallNote,
  CopilotResponse,
  DealAccount,
  DealObjection,
  SyncResponse,
  SyncStatus,
} from '@/types/deal';

interface ToastState {
  type: 'success' | 'error' | 'info';
  message: string;
}

function formatSyncStatusLabel(status: SyncStatus): string {
  switch (status) {
    case 'synced_live':
      return 'synced to Hindsight';
    case 'pending_live':
      return 'saved locally, pending sync';
    default:
      return 'saved locally';
  }
}

export default function DealMemoryDashboardPage() {
  const [accounts, setAccounts] = useState<DealAccount[]>([]);
  const [archivedCount, setArchivedCount] = useState<number>(0);
  const [includeArchived, setIncludeArchived] = useState<boolean>(false);
  const [selectedAccountId, setSelectedAccountId] =
    useState<AccountId>('finledger');
  const selectedAccountIdRef = useRef<AccountId>(selectedAccountId);
  selectedAccountIdRef.current = selectedAccountId;
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [stageCallLimit, setStageCallLimit] = useState<StagePreset>(20);
  const [includePlaybook, setIncludePlaybook] = useState<boolean>(true);
  const [isNewDealModalOpen, setIsNewDealModalOpen] = useState<boolean>(false);

  const [taskType, setTaskType] = useState<'call_brief' | 'follow_up_email'>(
    'call_brief'
  );
  const [memoryEnabled, setMemoryEnabled] = useState<boolean>(true);
  const [prompt, setPrompt] = useState<string>('');

  const [isSeeding, setIsSeeding] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isComparing, setIsComparing] = useState<boolean>(false);
  const [isCopilotStale, setIsCopilotStale] = useState<boolean>(false);

  const [singleResult, setSingleResult] = useState<CopilotResponse | null>(
    null
  );
  const [compareResults, setCompareResults] = useState<{
    off: CopilotResponse;
    on: CopilotResponse;
  } | null>(null);
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const activeRequestIdRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  const cancelActiveCopilotRequest = useCallback(() => {
    activeRequestIdRef.current += 1;
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    setIsGenerating(false);
    setIsComparing(false);
  }, []);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  const loadHealthAndAccounts = useCallback(
    async (withArchived = includeArchived) => {
      try {
        setLoadError(null);
        const accountsUrl = withArchived
          ? '/api/accounts?includeArchived=true'
          : '/api/accounts';

        const [healthRes, accountsRes] = await Promise.all([
          fetch('/api/health', { cache: 'no-store' }),
          fetch(accountsUrl, { cache: 'no-store' }),
        ]);

        if (!healthRes.ok || !accountsRes.ok) {
          setLoadError(
            `Failed to load workspace state (health=${healthRes.status}, accounts=${accountsRes.status}).`
          );
          return;
        }

        const healthData: HealthStatus = await healthRes.json();
        const accountsData: {
          accounts: DealAccount[];
          archivedCount?: number;
        } = await accountsRes.json();

        setHealth(healthData);
        const nextAccounts = accountsData.accounts ?? [];
        setAccounts(nextAccounts);
        setArchivedCount(accountsData.archivedCount ?? 0);

        if (
          nextAccounts.length > 0 &&
          !nextAccounts.some((a) => a.id === selectedAccountIdRef.current)
        ) {
          cancelActiveCopilotRequest();
          setSelectedAccountId(nextAccounts[0].id);
          setSingleResult(null);
          setCompareResults(null);
          setCopilotError(null);
          setIsCopilotStale(false);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Network error loading workspace state.'
        );
      }
    },
    [includeArchived, cancelActiveCopilotRequest]
  );

  useEffect(() => {
    void loadHealthAndAccounts(includeArchived);
  }, [includeArchived, loadHealthAndAccounts]);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
  }, []);

  const handleSelectAccount = (id: AccountId) => {
    cancelActiveCopilotRequest();
    setSelectedAccountId(id);
    setSingleResult(null);
    setCompareResults(null);
    setCopilotError(null);
    setIsCopilotStale(false);
  };

  const handleSelectStage = (stage: StagePreset) => {
    cancelActiveCopilotRequest();
    setStageCallLimit(stage);
    setSingleResult(null);
    setCompareResults(null);
    setCopilotError(null);
    setIsCopilotStale(false);
  };

  const handleAccountCreated = async (account: DealAccount) => {
    cancelActiveCopilotRequest();
    setIsNewDealModalOpen(false);
    setSelectedAccountId(account.id);
    setSingleResult(null);
    setCompareResults(null);
    setCopilotError(null);
    setIsCopilotStale(false);
    await loadHealthAndAccounts(includeArchived);
    showToast({
      type: 'success',
      message: `Created custom deal "${account.name}" (deal-${account.id}) and persisted to local store.`,
    });
  };

  const handleToggleArchiveAccount = async (account: DealAccount) => {
    const nextArchived = !Boolean(account.archived);
    try {
      const response = await fetch(
        `/api/accounts/${encodeURIComponent(account.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ archived: nextArchived }),
        }
      );
      const data = await response.json();
      if (!response.ok) {
        showToast({
          type: 'error',
          message: data.error ?? 'Failed to update archive status.',
        });
        return;
      }

      await loadHealthAndAccounts(includeArchived);
      showToast({
        type: 'info',
        message: nextArchived
          ? `Archived "${account.name}". Use the Archived filter to view or restore it.`
          : `Restored "${account.name}" to Your Deals.`,
      });
    } catch (error) {
      showToast({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Network error updating archive status.',
      });
    }
  };

  const handleSyncPending = async () => {
    setIsSyncing(true);
    try {
      const response = await fetch('/api/sync', { method: 'POST' });
      const data: SyncResponse = await response.json();
      await loadHealthAndAccounts(includeArchived);

      if (data.remainingPending === 0 && data.syncedCount > 0) {
        showToast({
          type: 'success',
          message: `Synced ${data.syncedCount} pending item${
            data.syncedCount === 1 ? '' : 's'
          } to Hindsight Cloud.`,
        });
      } else if (data.warnings.length > 0) {
        showToast({
          type: 'info',
          message: `Synced ${data.syncedCount}, ${data.remainingPending} remaining (${data.warnings[0]}).`,
        });
      } else {
        showToast({
          type: 'info',
          message: `Sync complete (${data.syncedCount} synced, ${data.remainingPending} pending).`,
        });
      }
    } catch (error) {
      showToast({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Network error syncing.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleResetAndSeed = async () => {
    setIsSeeding(true);
    setCopilotError(null);

    try {
      const response = await fetch('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 20, scope: 'examples' }),
      });

      const data = await response.json();
      if (!response.ok) {
        showToast({
          type: 'error',
          message: data.error ?? 'Failed to reset example deals.',
        });
        return;
      }

      cancelActiveCopilotRequest();
      setStageCallLimit(20);
      setSingleResult(null);
      setCompareResults(null);
      setIsCopilotStale(false);
      await loadHealthAndAccounts(includeArchived);

      const warningNote =
        Array.isArray(data.warnings) && data.warnings.length > 0
          ? ` (${data.warnings[0]})`
          : '';

      showToast({
        type: 'success',
        message: `Example deals reset (${String(data.mode).toUpperCase()}): ${
          data.accountsSeeded
        } example deals, ${data.callsSeeded} calls, ${
          data.patternsSeeded
        } example patterns.${
          data.customAccountCount > 0
            ? ` Your ${data.customAccountCount} custom deal(s) stayed untouched.`
            : ''
        }${warningNote}`,
      });
    } catch (error) {
      showToast({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Network error while resetting examples.',
      });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleCallLogged = async ({
    account,
    call,
    hindsightMode,
    promotedToPlaybook,
    warnings,
  }: {
    account: DealAccount;
    call: CallNote;
    hindsightMode: string;
    promotedToPlaybook: boolean;
    warnings?: string[];
  }) => {
    setAccounts((prev) =>
      prev.map((item) => (item.id === account.id ? account : item))
    );
    if (account.origin === 'example' && stageCallLimit < 20) {
      setStageCallLimit(20);
    }
    if (singleResult || compareResults) {
      setIsCopilotStale(true);
    }

    await loadHealthAndAccounts(includeArchived);

    const warnSuffix =
      warnings && warnings.length > 0 ? ` (${warnings[0]})` : '';
    showToast({
      type: 'success',
      message: `Call #${call.callNumber} saved to deal-${account.id} (${hindsightMode})${
        promotedToPlaybook
          ? ' and tactic anonymized & promoted to playbook-global.'
          : '.'
      }${warnSuffix}`,
    });
  };

  const handleObjectionUpdated = async ({
    account,
    objection,
    syncStatus,
    warnings,
  }: {
    account: DealAccount;
    objection: DealObjection;
    syncStatus: SyncStatus;
    warnings?: string[];
  }) => {
    setAccounts((prev) =>
      prev.map((item) => (item.id === account.id ? account : item))
    );
    if (
      account.id === selectedAccountIdRef.current &&
      (singleResult || compareResults)
    ) {
      setIsCopilotStale(true);
    }
    await loadHealthAndAccounts(includeArchived);

    const warnSuffix =
      warnings && warnings.length > 0 ? ` (${warnings[0]})` : '';
    showToast({
      type: 'success',
      message: `Objection "${objection.title}" marked ${objection.status.toUpperCase()} (${formatSyncStatusLabel(syncStatus)}).${warnSuffix}`,
    });
  };

  const activeAccount =
    accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;

  const callCopilotApi = async (
    useMemory: boolean,
    signal: AbortSignal
  ): Promise<CopilotResponse> => {
    const targetAccount = activeAccount;
    const response = await fetch('/api/copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        accountId: targetAccount?.id ?? selectedAccountId,
        taskType,
        prompt: prompt.trim() || undefined,
        memoryEnabled: useMemory,
        stageCallLimit:
          targetAccount?.origin === 'user' ? undefined : stageCallLimit,
        includePlaybook:
          targetAccount?.origin === 'user' ? includePlaybook : undefined,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error ?? 'Copilot request failed.');
    }
    return data as CopilotResponse;
  };

  const handleGenerateSingle = async () => {
    cancelActiveCopilotRequest();
    const reqId = activeRequestIdRef.current;
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setIsGenerating(true);
    setCopilotError(null);

    try {
      const result = await callCopilotApi(memoryEnabled, controller.signal);
      if (reqId !== activeRequestIdRef.current) return;
      setCompareResults(null);
      setSingleResult(result);
      setIsCopilotStale(false);
      await loadHealthAndAccounts(includeArchived);
    } catch (error) {
      if (
        reqId !== activeRequestIdRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return;
      }
      setCopilotError(
        error instanceof Error ? error.message : 'Failed to generate response.'
      );
    } finally {
      if (reqId === activeRequestIdRef.current) {
        activeAbortRef.current = null;
        setIsGenerating(false);
      }
    }
  };

  const handleCompareBeforeAfter = async () => {
    cancelActiveCopilotRequest();
    const reqId = activeRequestIdRef.current;
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setIsComparing(true);
    setCopilotError(null);
    setMemoryEnabled(true);

    try {
      const [offResult, onResult] = await Promise.all([
        callCopilotApi(false, controller.signal),
        callCopilotApi(true, controller.signal),
      ]);
      if (reqId !== activeRequestIdRef.current) return;
      setSingleResult(null);
      setCompareResults({ off: offResult, on: onResult });
      setIsCopilotStale(false);
      await loadHealthAndAccounts(includeArchived);
    } catch (error) {
      if (
        reqId !== activeRequestIdRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return;
      }
      setCopilotError(
        error instanceof Error
          ? error.message
          : 'Failed to compare Memory OFF vs Memory ON.'
      );
    } finally {
      if (reqId === activeRequestIdRef.current) {
        activeAbortRef.current = null;
        setIsComparing(false);
      }
    }
  };

  const inspectedResponse = compareResults ? compareResults.on : singleResult;

  const diagnosticWarnings = [
    health?.storage?.corruptRecoveryWarning,
    health?.storage?.lastWriteError
      ? `Disk write error: ${health.storage.lastWriteError}`
      : null,
    health?.hindsight.lastError
      ? `Hindsight notice: ${health.hindsight.lastError}`
      : null,
    health?.groq.lastError ? `Groq notice: ${health.groq.lastError}` : null,
  ].filter((item): item is string => Boolean(item));

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100 lg:h-[100dvh] lg:overflow-hidden">
      <TopBar
        selectedAccountId={selectedAccountId}
        activeAccountOrigin={activeAccount?.origin ?? 'example'}
        health={health}
        stageCallLimit={stageCallLimit}
        onSelectStage={handleSelectStage}
        onResetAndSeed={handleResetAndSeed}
        onSyncPending={handleSyncPending}
        isSeeding={isSeeding}
        isSyncing={isSyncing}
      />

      <AccountModal
        isOpen={isNewDealModalOpen}
        onClose={() => setIsNewDealModalOpen(false)}
        onCreated={handleAccountCreated}
      />

      {loadError && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-3 border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadHealthAndAccounts(includeArchived)}
            className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {diagnosticWarnings.map((warning, idx) => (
        <div
          key={idx}
          role="status"
          className="flex shrink-0 items-center gap-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-1.5 text-xs text-amber-200"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          <span>{warning}</span>
        </div>
      ))}

      {toast && (
        <div
          aria-live="polite"
          role="status"
          className="fixed bottom-4 right-4 z-50 flex max-w-md items-center justify-between gap-3 rounded-xl border border-white/[0.12] bg-zinc-900 px-3.5 py-2.5 text-xs text-zinc-200 shadow-2xl"
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            ) : toast.type === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 3-Pane 100dvh App Shell */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 bg-zinc-950 p-3 lg:grid-cols-[260px_minmax(0,1fr)_264px] xl:grid-cols-[310px_minmax(0,1fr)_330px]">
        <div className="min-h-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-900/40">
          <DealTimelinePane
            accounts={accounts}
            archivedCount={archivedCount}
            includeArchived={includeArchived}
            onToggleIncludeArchived={() =>
              setIncludeArchived((prev) => !prev)
            }
            selectedAccountId={selectedAccountId}
            onSelectAccount={handleSelectAccount}
            stageCallLimit={stageCallLimit}
            onOpenNewDealModal={() => setIsNewDealModalOpen(true)}
            onToggleArchiveAccount={handleToggleArchiveAccount}
            onCallLogged={handleCallLogged}
            onObjectionUpdated={handleObjectionUpdated}
          />
        </div>

        <div className="min-h-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-900/40">
          <CopilotPane
            account={activeAccount}
            stageCallLimit={stageCallLimit}
            includePlaybook={includePlaybook}
            onToggleIncludePlaybook={setIncludePlaybook}
            taskType={taskType}
            onChangeTaskType={(nextTaskType) => {
              setTaskType(nextTaskType);
              const displayedTask =
                compareResults?.on.taskType ?? singleResult?.taskType;
              if (displayedTask && displayedTask !== nextTaskType) {
                setIsCopilotStale(true);
              }
            }}
            memoryEnabled={memoryEnabled}
            onToggleMemory={(enabled) => {
              setMemoryEnabled(enabled);
              const hadCompare = compareResults !== null;
              setCompareResults(null);
              if (
                (singleResult && singleResult.memoryEnabled !== enabled) ||
                hadCompare
              ) {
                setIsCopilotStale(true);
              }
            }}
            prompt={prompt}
            onChangePrompt={setPrompt}
            onGenerateSingle={handleGenerateSingle}
            onCompareBeforeAfter={handleCompareBeforeAfter}
            isGenerating={isGenerating}
            isComparing={isComparing}
            isStale={isCopilotStale}
            singleResult={singleResult}
            compareResults={compareResults}
            errorMessage={copilotError}
          />
        </div>

        <div className="min-h-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-900/40">
          <RecallInspectorPane
            selectedAccountId={selectedAccountId}
            activeAccountOrigin={activeAccount?.origin ?? 'example'}
            activeAccountCallsCount={activeAccount?.calls.length ?? 0}
            stageCallLimit={stageCallLimit}
            includePlaybook={includePlaybook}
            memoryEnabled={memoryEnabled}
            inspectedResponse={inspectedResponse}
            isCompareView={Boolean(compareResults)}
          />
        </div>
      </main>
    </div>
  );
}
