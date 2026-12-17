'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Building2, X } from 'lucide-react';
import type { DealAccount } from '@/types/deal';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (account: DealAccount) => void;
}

export default function AccountModal({
  isOpen,
  onClose,
  onCreated,
}: AccountModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const idPrefix = useId();

  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [dealValueArr, setDealValueArr] = useState('');
  const [targetCloseQuarter, setTargetCloseQuarter] = useState('');
  const [summary, setSummary] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const resetFields = () => {
    setName('');
    setIndustry('');
    setDealValueArr('');
    setTargetCloseQuarter('');
    setSummary('');
    setError(null);
  };

  const handleClose = () => {
    if (isSubmitting) return;
    resetFields();
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || !industry.trim()) {
      setError('Please enter both Account Name and Industry.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          industry: industry.trim(),
          dealValueArr: dealValueArr.trim() || undefined,
          targetCloseQuarter: targetCloseQuarter.trim() || undefined,
          summary: summary.trim() || undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? 'Failed to create deal account.');
        return;
      }

      resetFields();
      onCreated(data.account as DealAccount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Network error creating account.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          handleClose();
        }
      }}
      aria-labelledby={`${idPrefix}-title`}
      className="m-auto w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#0b1222] p-0 text-slate-100 shadow-2xl backdrop:bg-slate-950/75 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2
            id={`${idPrefix}-title`}
            className="text-sm font-semibold text-white"
          >
            Create New Deal Account
          </h2>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          aria-label="Close modal"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 p-5" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label
            htmlFor={`${idPrefix}-name`}
            className="mb-1 block text-xs font-medium text-slate-300"
          >
            Account Name *
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Acme Cloud"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-industry`}
            className="mb-1 block text-xs font-medium text-slate-300"
          >
            Industry *
          </label>
          <input
            id={`${idPrefix}-industry`}
            type="text"
            required
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            placeholder="e.g. Fintech, Healthcare SaaS, DevTools"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`${idPrefix}-arr`}
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Deal Value (ARR)
            </label>
            <input
              id={`${idPrefix}-arr`}
              type="text"
              value={dealValueArr}
              onChange={(e) => setDealValueArr(e.target.value)}
              placeholder="e.g. $140k ARR"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-quarter`}
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Target Close Quarter
            </label>
            <input
              id={`${idPrefix}-quarter`}
              type="text"
              value={targetCloseQuarter}
              onChange={(e) => setTargetCloseQuarter(e.target.value)}
              placeholder="e.g. Q4 2026"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-summary`}
            className="mb-1 block text-xs font-medium text-slate-300"
          >
            Deal Summary (optional)
          </label>
          <textarea
            id={`${idPrefix}-summary`}
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Key scope, use case, and initial deal context..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? 'Creating...' : 'Create Deal'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
