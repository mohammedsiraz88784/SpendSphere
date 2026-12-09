import React, { useEffect, useRef, useState } from 'react';
import { ALL_CATEGORIES } from '../../data/illustrativeData';
import type {
  BudgetFormDraft,
  BudgetKind,
  ExpenseCategory,
  PersistentBudget,
} from '../../types/finance';
import { validateBudgetDraft } from '../../utils/budgetsAndInsights';
import { formatMinorToMajorInput } from '../../utils/money';
import { Modal } from '../ui/Modal';

interface BudgetFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  scopeLabel: string;
  defaultWarningThreshold: number;
  existingBudgets: PersistentBudget[];
  editingBudget: PersistentBudget | null;
  onSubmit: (draft: BudgetFormDraft) => Promise<void>;
}

export function BudgetFormModal({
  isOpen,
  onClose,
  scopeLabel,
  defaultWarningThreshold,
  existingBudgets,
  editingBudget,
  onSubmit,
}: BudgetFormModalProps) {
  const [budgetKind, setBudgetKind] = useState<BudgetKind>('category');
  const [category, setCategory] = useState<'' | ExpenseCategory>(
    ALL_CATEGORIES[0]
  );
  const [limitMajorInput, setLimitMajorInput] = useState('');
  const [warningThresholdPercent, setWarningThresholdPercent] = useState(
    defaultWarningThreshold
  );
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

    if (editingBudget) {
      setBudgetKind(editingBudget.budgetKind);
      setCategory(editingBudget.category);
      setLimitMajorInput(formatMinorToMajorInput(editingBudget.limitMinor));
      setWarningThresholdPercent(editingBudget.warningThresholdPercent);
      setNotes(editingBudget.notes ?? '');
    } else {
      const hasOverall = existingBudgets.some((b) => b.budgetKind === 'overall');
      const usedCategories = new Set(
        existingBudgets
          .filter((b) => b.budgetKind === 'category')
          .map((b) => b.category)
      );
      const firstAvailableCategory =
        ALL_CATEGORIES.find((cat) => !usedCategories.has(cat)) ??
        ALL_CATEGORIES[0];

      setBudgetKind(hasOverall ? 'category' : 'overall');
      setCategory(hasOverall ? firstAvailableCategory : '');
      setLimitMajorInput('');
      setWarningThresholdPercent(
        Math.min(100, Math.max(50, Math.round(defaultWarningThreshold || 80)))
      );
      setNotes('');
    }
  }, [isOpen, editingBudget, existingBudgets, defaultWarningThreshold]);

  const handleKindChange = (nextKind: BudgetKind) => {
    setBudgetKind(nextKind);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.category;
      delete next.budgetKind;
      return next;
    });
    if (nextKind === 'overall') {
      setCategory('');
    } else if (!category) {
      const usedCategories = new Set(
        existingBudgets
          .filter((b) => b.budgetKind === 'category' && b.id !== editingBudget?.id)
          .map((b) => b.category)
      );
      setCategory(
        ALL_CATEGORIES.find((cat) => !usedCategories.has(cat)) ??
          ALL_CATEGORIES[0]
      );
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
    setSubmitError(null);

    const draft: BudgetFormDraft = {
      budgetKind,
      category: budgetKind === 'overall' ? '' : category,
      limitMajorInput,
      warningThresholdPercent,
      notes,
    };

    const validation = validateBudgetDraft(
      draft,
      existingBudgets,
      editingBudget?.id
    );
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
        error instanceof Error ? error.message : 'Unable to save budget right now.'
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
      title={editingBudget ? 'Edit monthly budget' : 'Create monthly budget'}
      subtitle={`Applies to ${scopeLabel} · Evaluated strictly against recorded INR expenses for the current month.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Budget Kind */}
        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-700">
            Budget scope
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleKindChange('overall')}
              className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                budgetKind === 'overall'
                  ? 'border-emerald-700 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className="block font-semibold">Overall Monthly</span>
              <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                Tracks all spending in scope
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleKindChange('category')}
              className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                budgetKind === 'category'
                  ? 'border-emerald-700 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className="block font-semibold">Category-Specific</span>
              <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                Tracks one category cap
              </span>
            </button>
          </div>
          {fieldErrors.budgetKind && (
            <p className="mt-1 text-xs text-rose-700">{fieldErrors.budgetKind}</p>
          )}
        </div>

        {/* Category selector when category-specific */}
        {budgetKind === 'category' && (
          <div>
            <label
              htmlFor="budget-category"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Spending category
            </label>
            <select
              id="budget-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              {ALL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {fieldErrors.category && (
              <p className="mt-1 text-xs text-rose-700">{fieldErrors.category}</p>
            )}
          </div>
        )}

        {budgetKind === 'overall' && fieldErrors.category && (
          <p className="text-xs text-rose-700">{fieldErrors.category}</p>
        )}

        {/* Monthly limit & Alert threshold */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="budget-limit"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Monthly budget limit (₹ INR)
            </label>
            <input
              id="budget-limit"
              type="text"
              inputMode="decimal"
              value={limitMajorInput}
              onChange={(e) => setLimitMajorInput(e.target.value)}
              placeholder="e.g. 15000"
              className="tabular-figure w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            {fieldErrors.limitMajorInput && (
              <p className="mt-1 text-xs text-rose-700">
                {fieldErrors.limitMajorInput}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="budget-threshold"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Approaching alert threshold (%)
            </label>
            <input
              id="budget-threshold"
              type="number"
              min={50}
              max={100}
              value={warningThresholdPercent}
              onChange={(e) =>
                setWarningThresholdPercent(Number.parseInt(e.target.value, 10) || 80)
              }
              className="tabular-figure w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            {fieldErrors.warningThresholdPercent && (
              <p className="mt-1 text-xs text-rose-700">
                {fieldErrors.warningThresholdPercent}
              </p>
            )}
          </div>
        </div>

        {/* Optional Notes */}
        <div>
          <label
            htmlFor="budget-notes"
            className="mb-1.5 block text-xs font-medium text-slate-700"
          >
            Notes <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input
            id="budget-notes"
            type="text"
            maxLength={160}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Includes weekend Swiggy/Zomato orders"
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
            {saving
              ? 'Saving...'
              : editingBudget
                ? 'Save changes'
                : 'Create budget'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
