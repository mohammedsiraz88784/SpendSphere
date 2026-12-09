import React, { useEffect, useRef, useState } from 'react';
import { ALL_CATEGORIES, ALL_PAYMENT_METHODS } from '../../data/illustrativeData';
import type {
  ExpenseCategory,
  ExpenseFormSubmitPayload,
  PaymentMethod,
  PersonalExpense,
  PersonalExpenseDraft,
  SharedGroupExpense,
  UserGroupMembership,
} from '../../types/finance';
import {
  EXPENSE_CONSTRAINTS,
  getTodayIsoDate,
  validateExpenseDraft,
} from '../../utils/expenseAnalytics';
import { canWriteGroupExpenses } from '../../utils/groupValidation';
import {
  formatMinorINR,
  formatMinorToMajorInput,
  parseMajorToMinor,
} from '../../utils/money';
import { Modal } from '../ui/Modal';

export type EditableExpenseTarget =
  | { kind: 'private'; expense: PersonalExpense }
  | { kind: 'group'; expense: SharedGroupExpense; groupName: string }
  | null;

interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingTarget: EditableExpenseTarget;
  defaultGroupId?: string | null;
  memberships: UserGroupMembership[];
  onSubmitExpense: (
    payload: ExpenseFormSubmitPayload,
    editingTarget: EditableExpenseTarget
  ) => Promise<void>;
}

function buildInitialDraft(target: EditableExpenseTarget): PersonalExpenseDraft {
  if (target?.kind === 'private') {
    const e = target.expense;
    return {
      amountMajorInput: formatMinorToMajorInput(e.amountMinor),
      category: e.category,
      description: e.description,
      expenseDate: e.expenseDate,
      paymentMethod: e.paymentMethod,
      merchant: e.merchant ?? '',
      visibility: e.visibility,
    };
  }
  if (target?.kind === 'group') {
    const e = target.expense;
    return {
      amountMajorInput: formatMinorToMajorInput(e.amountMinor),
      category: e.category,
      description: e.description,
      expenseDate: e.expenseDate,
      paymentMethod: e.paymentMethod,
      merchant: e.merchant ?? '',
      visibility: 'private',
    };
  }
  return {
    amountMajorInput: '',
    category: 'Groceries & Kirana',
    description: '',
    expenseDate: getTodayIsoDate(),
    paymentMethod: 'UPI',
    merchant: '',
    visibility: 'private',
  };
}

export function ExpenseFormModal({
  isOpen,
  onClose,
  editingTarget,
  defaultGroupId,
  memberships,
  onSubmitExpense,
}: ExpenseFormModalProps) {
  const writableGroups = memberships.filter((m) => canWriteGroupExpenses(m.role));

  const [draft, setDraft] = useState<PersonalExpenseDraft>(() =>
    buildInitialDraft(editingTarget)
  );
  const [targetType, setTargetType] = useState<'private' | 'group'>('private');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(buildInitialDraft(editingTarget));
    setFieldErrors({});
    setSubmitError(null);
    setSaving(false);

    const currentWritable = memberships.filter((m) => canWriteGroupExpenses(m.role));
    if (editingTarget?.kind === 'group') {
      setTargetType('group');
      setSelectedGroupId(editingTarget.expense.groupId);
    } else if (editingTarget?.kind === 'private') {
      setTargetType('private');
      setSelectedGroupId('');
    } else if (
      defaultGroupId &&
      currentWritable.some((g) => g.groupId === defaultGroupId)
    ) {
      setTargetType('group');
      setSelectedGroupId(defaultGroupId);
    } else {
      setTargetType('private');
      setSelectedGroupId(currentWritable[0]?.groupId ?? '');
    }
    // Intentionally omit `memberships` so live Firestore snapshots never wipe in-progress edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingTarget, defaultGroupId]);

  // If the user's writable group list changes while open, fall back cleanly without resetting form text
  useEffect(() => {
    if (!isOpen || editingTarget) return;
    if (
      targetType === 'group' &&
      !writableGroups.some((g) => g.groupId === selectedGroupId)
    ) {
      if (writableGroups[0]) {
        setSelectedGroupId(writableGroups[0].groupId);
      } else {
        setTargetType('private');
        setSelectedGroupId('');
      }
    }
  }, [isOpen, editingTarget, targetType, selectedGroupId, writableGroups]);

  const parsedPreview = parseMajorToMinor(draft.amountMajorInput);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
    setSubmitError(null);

    const validation = validateExpenseDraft(draft);
    const nextErrors: Record<string, string> = validation.ok ? {} : { ...validation.errors };

    if (targetType === 'group' && !selectedGroupId) {
      nextErrors.selectedGroupId = 'Please select which group to share this expense with.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setSaving(true);
    try {
      await onSubmitExpense(
        {
          draft,
          targetType,
          selectedGroupId: targetType === 'group' ? selectedGroupId : undefined,
        },
        editingTarget
      );
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Unable to save expense. Please try again.'
      );
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const updateField = <K extends keyof PersonalExpenseDraft>(
    key: K,
    value: PersonalExpenseDraft[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const isEditing = Boolean(editingTarget);

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => undefined : onClose}
      title={
        editingTarget?.kind === 'group'
          ? `Edit Shared Expense · ${editingTarget.groupName}`
          : editingTarget?.kind === 'private'
          ? 'Edit Private Expense'
          : 'Log Expense'
      }
      subtitle="Amounts are stored in Firestore as exact integer paise (INR). Choose explicitly whether this expense stays private or is shared with one selected group."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {submitError}
          </div>
        )}

        {/* Visibility / Scope Selection */}
        {!isEditing ? (
          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-slate-700">
              Visibility Scope
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTargetType('private')}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  targetType === 'private'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Private Expense
              </button>
              <button
                type="button"
                disabled={writableGroups.length === 0}
                onClick={() => {
                  setTargetType('group');
                  if (!selectedGroupId && writableGroups[0]) {
                    setSelectedGroupId(writableGroups[0].groupId);
                  }
                }}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                  targetType === 'group'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Shared with a Group
              </button>
            </div>

            {targetType === 'group' ? (
              <div>
                <label
                  htmlFor="pe-target-group"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Select Group <span className="text-red-600">*</span>
                </label>
                <select
                  id="pe-target-group"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
                >
                  {writableGroups.map((group) => (
                    <option key={group.groupId} value={group.groupId}>
                      {group.groupName} ({group.groupKind} · {group.role})
                    </option>
                  ))}
                </select>
                {fieldErrors.selectedGroupId && (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {fieldErrors.selectedGroupId}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-slate-500">
                  Shared only with members of this specific group. Other groups you belong to will not see it.
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                {writableGroups.length === 0
                  ? 'Saved strictly to your private ledger. Create or join a group in Family Hub as Owner or Member to log shared expenses.'
                  : 'Saved strictly to your private ledger. No group member or owner can access your private expenses.'}
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-600">
            Scope:{' '}
            <strong className="font-medium text-slate-900">
              {editingTarget?.kind === 'group'
                ? `Shared with ${editingTarget.groupName}`
                : 'Private Expense (Only Me)'}
            </strong>
          </div>
        )}

        {/* Amount & Expense Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="pe-amount"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Amount (INR ₹) <span className="text-red-600">*</span>
            </label>
            <input
              id="pe-amount"
              type="text"
              inputMode="decimal"
              value={draft.amountMajorInput}
              onChange={(e) => updateField('amountMajorInput', e.target.value)}
              placeholder="e.g., 1250 or 450.50"
              aria-invalid={Boolean(fieldErrors.amountMajorInput)}
              className={`w-full h-10 px-3 text-sm bg-white border rounded-lg text-slate-900 tabular-figure placeholder:text-slate-400 focus:border-[#0D6E52] ${
                fieldErrors.amountMajorInput ? 'border-red-400' : 'border-slate-300'
              }`}
            />
            {fieldErrors.amountMajorInput ? (
              <p role="alert" className="mt-1 text-xs text-red-700">
                {fieldErrors.amountMajorInput}
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-500 tabular-figure">
                {parsedPreview.ok
                  ? `Stored as ${parsedPreview.amountMinor.toLocaleString('en-IN')} paise (${formatMinorINR(
                      parsedPreview.amountMinor
                    )})`
                  : 'Supports up to 2 decimal places (paise)'}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="pe-date"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Expense Date <span className="text-red-600">*</span>
            </label>
            <input
              id="pe-date"
              type="date"
              value={draft.expenseDate}
              onChange={(e) => updateField('expenseDate', e.target.value)}
              aria-invalid={Boolean(fieldErrors.expenseDate)}
              className={`w-full h-10 px-3 text-sm bg-white border rounded-lg text-slate-900 tabular-figure focus:border-[#0D6E52] ${
                fieldErrors.expenseDate ? 'border-red-400' : 'border-slate-300'
              }`}
            />
            {fieldErrors.expenseDate && (
              <p role="alert" className="mt-1 text-xs text-red-700">
                {fieldErrors.expenseDate}
              </p>
            )}
          </div>
        </div>

        {/* Description */}
        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <label
              htmlFor="pe-description"
              className="block text-xs font-medium text-slate-700"
            >
              Description <span className="text-red-600">*</span>
            </label>
            <span className="text-[11px] text-slate-400 tabular-figure">
              {draft.description.trim().length}/{EXPENSE_CONSTRAINTS.descriptionMaxLength}
            </span>
          </div>
          <input
            id="pe-description"
            type="text"
            maxLength={EXPENSE_CONSTRAINTS.descriptionMaxLength}
            value={draft.description}
            onChange={(e) => updateField('description', e.target.value)}
            placeholder="e.g., Weekly vegetables and milk"
            aria-invalid={Boolean(fieldErrors.description)}
            className={`w-full h-10 px-3 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0D6E52] ${
              fieldErrors.description ? 'border-red-400' : 'border-slate-300'
            }`}
          />
          {fieldErrors.description && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {fieldErrors.description}
            </p>
          )}
        </div>

        {/* Category & Payment Method */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="pe-category"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Category <span className="text-red-600">*</span>
            </label>
            <select
              id="pe-category"
              value={draft.category}
              onChange={(e) => updateField('category', e.target.value as ExpenseCategory)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
            >
              {ALL_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="pe-payment"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Payment Method <span className="text-red-600">*</span>
            </label>
            <select
              id="pe-payment"
              value={draft.paymentMethod}
              onChange={(e) =>
                updateField('paymentMethod', e.target.value as PaymentMethod)
              }
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
            >
              {ALL_PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Optional Merchant */}
        <div>
          <label
            htmlFor="pe-merchant"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Merchant or Payee <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            id="pe-merchant"
            type="text"
            maxLength={EXPENSE_CONSTRAINTS.merchantMaxLength}
            value={draft.merchant}
            onChange={(e) => updateField('merchant', e.target.value)}
            placeholder="e.g., Swiggy, Local Kirana, BESCOM"
            aria-invalid={Boolean(fieldErrors.merchant)}
            className={`w-full h-10 px-3 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0D6E52] ${
              fieldErrors.merchant ? 'border-red-400' : 'border-slate-300'
            }`}
          />
          {fieldErrors.merchant && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {fieldErrors.merchant}
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {saving
              ? 'Saving...'
              : isEditing
              ? 'Save Changes'
              : targetType === 'group'
              ? 'Save Shared Expense'
              : 'Save Private Expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
