import React, { useEffect, useRef, useState } from 'react';
import type {
  GoalFormDraft,
  GoalStoredStatus,
  NumberingStyle,
  PersistentGoal,
} from '../../types/finance';
import {
  formatIsoDateUtc,
  MAX_GOAL_AMOUNT_MINOR,
  parseInrToMinorWithBounds,
  validateGoalDraft,
} from '../../utils/budgetsAndInsights';
import { formatMinorINR, formatMinorToMajorInput } from '../../utils/money';
import { Modal } from '../ui/Modal';

interface GoalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  scopeLabel: string;
  editingGoal: PersistentGoal | null;
  onSubmit: (draft: GoalFormDraft) => Promise<void>;
}

function getDefaultTargetDate(): string {
  const date = new Date();
  date.setMonth(date.getMonth() + 6);
  return formatIsoDateUtc(date);
}

export function GoalFormModal({
  isOpen,
  onClose,
  scopeLabel,
  editingGoal,
  onSubmit,
}: GoalFormModalProps) {
  const [name, setName] = useState('');
  const [targetMajorInput, setTargetMajorInput] = useState('');
  const [currentMajorInput, setCurrentMajorInput] = useState('0');
  const [monthlyContributionMajorInput, setMonthlyContributionMajorInput] =
    useState('');
  const [targetDate, setTargetDate] = useState(getDefaultTargetDate);
  const [status, setStatus] = useState<GoalStoredStatus>('active');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setSubmitError(null);
    setSaving(false);

    if (editingGoal) {
      setName(editingGoal.name);
      setTargetMajorInput(formatMinorToMajorInput(editingGoal.targetMinor));
      setCurrentMajorInput(formatMinorToMajorInput(editingGoal.currentMinor));
      setMonthlyContributionMajorInput(
        formatMinorToMajorInput(editingGoal.monthlyContributionMinor)
      );
      setTargetDate(editingGoal.targetDate);
      setStatus(editingGoal.status);
      setNotes(editingGoal.notes ?? '');
    } else {
      setName('');
      setTargetMajorInput('');
      setCurrentMajorInput('0');
      setMonthlyContributionMajorInput('');
      setTargetDate(getDefaultTargetDate());
      setStatus('active');
      setNotes('');
    }
  }, [isOpen, editingGoal]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
    setSubmitError(null);

    const draft: GoalFormDraft = {
      name,
      targetMajorInput,
      currentMajorInput,
      monthlyContributionMajorInput,
      targetDate,
      status,
      notes,
    };

    const validation = validateGoalDraft(draft);
    if (!validation.ok) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setSaving(true);
    try {
      await onSubmit(draft);
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to save goal right now.'
      );
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingGoal ? 'Edit savings goal' : 'Create savings goal'}
      subtitle={`Scope: ${scopeLabel} · Tracked in exact INR paise.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="goal-name"
            className="mb-1.5 block text-xs font-medium text-slate-700"
          >
            Goal name
          </label>
          <input
            id="goal-name"
            type="text"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Emergency Medical Buffer or Diwali Family Trip"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs text-rose-700">{fieldErrors.name}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="goal-target"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Target amount (₹ INR)
            </label>
            <input
              id="goal-target"
              type="text"
              inputMode="decimal"
              value={targetMajorInput}
              onChange={(e) => setTargetMajorInput(e.target.value)}
              placeholder="e.g. 200000"
              className="tabular-figure w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            {fieldErrors.targetMajorInput && (
              <p className="mt-1 text-xs text-rose-700">
                {fieldErrors.targetMajorInput}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="goal-current"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Current saved progress (₹ INR)
            </label>
            <input
              id="goal-current"
              type="text"
              inputMode="decimal"
              value={currentMajorInput}
              onChange={(e) => setCurrentMajorInput(e.target.value)}
              placeholder="e.g. 45000"
              className="tabular-figure w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            {fieldErrors.currentMajorInput && (
              <p className="mt-1 text-xs text-rose-700">
                {fieldErrors.currentMajorInput}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="goal-monthly"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Planned monthly saving (₹ INR)
            </label>
            <input
              id="goal-monthly"
              type="text"
              inputMode="decimal"
              value={monthlyContributionMajorInput}
              onChange={(e) => setMonthlyContributionMajorInput(e.target.value)}
              placeholder="e.g. 15000"
              className="tabular-figure w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            {fieldErrors.monthlyContributionMajorInput && (
              <p className="mt-1 text-xs text-rose-700">
                {fieldErrors.monthlyContributionMajorInput}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="goal-date"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Target date
            </label>
            <input
              id="goal-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            {fieldErrors.targetDate && (
              <p className="mt-1 text-xs text-rose-700">{fieldErrors.targetDate}</p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="goal-status"
            className="mb-1.5 block text-xs font-medium text-slate-700"
          >
            Goal status
          </label>
          <select
            id="goal-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as GoalStoredStatus)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="completed">Completed</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="goal-notes"
            className="mb-1.5 block text-xs font-medium text-slate-700"
          >
            Notes <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input
            id="goal-notes"
            type="text"
            maxLength={200}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Parked in recurring deposit or liquid buffer"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
          {fieldErrors.notes && (
            <p className="mt-1 text-xs text-rose-700">{fieldErrors.notes}</p>
          )}
        </div>

        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            {submitError}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Saving...' : editingGoal ? 'Save changes' : 'Create goal'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface GoalProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  goal: PersistentGoal | null;
  numberingStyle: NumberingStyle;
  onUpdateProgress: (goal: PersistentGoal, nextCurrentMinor: number) => Promise<void>;
}

export function GoalProgressModal({
  isOpen,
  onClose,
  goal,
  numberingStyle,
  onUpdateProgress,
}: GoalProgressModalProps) {
  const [mode, setMode] = useState<'add' | 'set'>('add');
  const [amountInput, setAmountInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!isOpen || !goal) return;
    setMode('add');
    setAmountInput('');
    setError(null);
    setSaving(false);
    submittingRef.current = false;
  }, [isOpen, goal]);

  if (!goal) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
    setError(null);

    const parsed = parseInrToMinorWithBounds(amountInput, {
      allowZero: mode === 'set',
      maxMinor: MAX_GOAL_AMOUNT_MINOR,
      fieldLabel: mode === 'add' ? 'Contribution amount' : 'Updated saved total',
    });

    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }

    const nextCurrentMinor =
      mode === 'add' ? goal.currentMinor + parsed.amountMinor : parsed.amountMinor;

    if (nextCurrentMinor > MAX_GOAL_AMOUNT_MINOR) {
      setError('Total saved progress exceeds the supported maximum.');
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      await onUpdateProgress(goal, nextCurrentMinor);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update goal progress.'
      );
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Update progress · ${goal.name}`}
      subtitle={`Current saved: ${formatMinorINR(goal.currentMinor, numberingStyle)} of ${formatMinorINR(goal.targetMinor, numberingStyle)}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('add');
              setAmountInput('');
              setError(null);
            }}
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              mode === 'add'
                ? 'border-emerald-700 bg-emerald-50/70 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Add contribution (+₹)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('set');
              setAmountInput(formatMinorToMajorInput(goal.currentMinor));
              setError(null);
            }}
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              mode === 'set'
                ? 'border-emerald-700 bg-emerald-50/70 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Set exact total (₹)
          </button>
        </div>

        <div>
          <label
            htmlFor="goal-progress-input"
            className="mb-1.5 block text-xs font-medium text-slate-700"
          >
            {mode === 'add'
              ? 'Amount to add (₹ INR)'
              : 'New total saved balance (₹ INR)'}
          </label>
          <input
            id="goal-progress-input"
            type="text"
            inputMode="decimal"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            placeholder={mode === 'add' ? 'e.g. 5000' : 'e.g. 60000'}
            className="tabular-figure w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
          {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Updating...' : 'Save progress'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
