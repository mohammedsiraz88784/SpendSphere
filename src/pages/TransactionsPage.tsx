import React, { useMemo, useRef, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, Wallet } from 'lucide-react';
import { ALL_CATEGORIES, ALL_PAYMENT_METHODS } from '../data/illustrativeData';
import type {
  AppSettings,
  ExpenseCategory,
  ExpenseFilterState,
  ExpenseSortOption,
  PaymentMethod,
  PersonalExpense,
  ViewStatus,
} from '../types/finance';
import { sanitizeCsvCell } from '../utils/csvSafe';
import {
  DEFAULT_EXPENSE_FILTERS,
  filterAndSortExpenses,
} from '../utils/expenseAnalytics';
import { formatDisplayDate } from '../utils/format';
import { formatMinorINR, formatMinorToMajorInput } from '../utils/money';
import { PageHeader } from '../components/ui/PageHeader';
import { SignInCard } from '../components/ui/SignInCard';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '../components/ui/StateFeedback';

interface TransactionsPageProps {
  expenses: PersonalExpense[];
  settings: AppSettings;
  isAuthenticated: boolean;
  authReady: boolean;
  dataLoading: boolean;
  dataError: string | null;
  viewStatusOverride: ViewStatus;
  onRetryData: () => void;
  onOpenAddExpense: () => void;
  onEditExpense: (expense: PersonalExpense) => void;
  onDeleteExpense: (expenseId: string) => Promise<void>;
}

export function TransactionsPage({
  expenses,
  settings,
  isAuthenticated,
  authReady,
  dataLoading,
  dataError,
  viewStatusOverride,
  onRetryData,
  onOpenAddExpense,
  onEditExpense,
  onDeleteExpense,
}: TransactionsPageProps) {
  const [filters, setFilters] = useState<ExpenseFilterState>(DEFAULT_EXPENSE_FILTERS);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deletingRef = useRef(false);

  const hasInvertedDateRange = Boolean(
    filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
  );

  const filteredExpenses = useMemo(
    () => filterAndSortExpenses(expenses, filters),
    [expenses, filters]
  );

  const filteredTotalMinor = useMemo(
    () => filteredExpenses.reduce((sum, item) => sum + item.amountMinor, 0),
    [filteredExpenses]
  );

  const hasActiveFilters =
    filters.searchQuery.trim() !== '' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.category !== 'all' ||
    filters.paymentMethod !== 'all' ||
    filters.minAmountMajor.trim() !== '' ||
    filters.maxAmountMajor.trim() !== '' ||
    filters.visibility !== 'all';

  const resetFilters = () => setFilters(DEFAULT_EXPENSE_FILTERS);

  const handleConfirmDelete = async (expenseId: string) => {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeletingId(expenseId);
    setDeleteError(null);
    try {
      await onDeleteExpense(expenseId);
      setConfirmDeleteId(null);
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : 'Unable to delete expense. Please try again.'
      );
    } finally {
      deletingRef.current = false;
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Expense Date',
      'Description',
      'Merchant',
      'Category',
      'Payment Method',
      'Visibility',
      'Currency',
      'Amount (Major)',
      'Amount (Minor Paise)',
    ];
    const rows = filteredExpenses.map((item) => [
      sanitizeCsvCell(item.expenseDate),
      sanitizeCsvCell(item.description),
      sanitizeCsvCell(item.merchant ?? ''),
      sanitizeCsvCell(item.category),
      sanitizeCsvCell(item.paymentMethod),
      sanitizeCsvCell(item.visibility),
      sanitizeCsvCell(item.currencyCode),
      sanitizeCsvCell(formatMinorToMajorInput(item.amountMinor)),
      sanitizeCsvCell(item.amountMinor),
    ]);
    const csvContent = [
      headers.map((header) => sanitizeCsvCell(header)).join(','),
      ...rows.map((r) => r.join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'spendsphere-personal-expenses.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const isLoading =
    !authReady ||
    viewStatusOverride === 'loading' ||
    (isAuthenticated && dataLoading);
  const effectiveError =
    viewStatusOverride === 'error'
      ? 'Preview error state is active in Settings. Retry or switch back to Normal in Settings.'
      : dataError;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Private Personal Expenses"
        subtitle="Your strictly private INR ledger stored under your account UID. Group members cannot see these entries—use Family Hub or choose a group in Log Expense to share."
        actions={
          isAuthenticated ? (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredExpenses.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={onOpenAddExpense}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Log Expense</span>
              </button>
            </>
          ) : undefined
        }
      />

      {isLoading && <LoadingSkeleton variant="table" rows={6} />}

      {!isLoading && !isAuthenticated && (
        <SignInCard title="Sign in to view and manage your private expenses" />
      )}

      {!isLoading && isAuthenticated && effectiveError && (
        <ErrorState
          title="Could not load your personal ledger"
          message={effectiveError}
          onRetry={onRetryData}
        />
      )}

      {!isLoading && isAuthenticated && !effectiveError && (
        <>
          {deleteError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
            >
              {deleteError}
            </div>
          )}

          {/* Comprehensive Filter & Search Panel */}
          {expenses.length > 0 && (
            <section
              aria-label="Filter personal expenses"
              className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-3.5"
            >
              {/* Row 1: Search & Sort */}
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                <div className="relative flex-1 min-w-0">
                  <label htmlFor="pe-search" className="sr-only">
                    Search expenses by description, merchant, or category
                  </label>
                  <Search
                    className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="pe-search"
                    type="search"
                    value={filters.searchQuery}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
                    }
                    placeholder="Search description, merchant, or category..."
                    className="w-full h-10 pl-9 pr-3 text-sm bg-slate-50/70 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D6E52]"
                  />
                </div>

                <div className="w-full md:w-52 shrink-0">
                  <label htmlFor="pe-sort" className="sr-only">
                    Sort expenses
                  </label>
                  <select
                    id="pe-sort"
                    value={filters.sortBy}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        sortBy: e.target.value as ExpenseSortOption,
                      }))
                    }
                    className="w-full h-10 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:border-[#0D6E52]"
                  >
                    <option value="date-desc">Sort: Newest date first</option>
                    <option value="date-asc">Sort: Oldest date first</option>
                    <option value="amount-desc">Sort: Highest amount</option>
                    <option value="amount-asc">Sort: Lowest amount</option>
                  </select>
                </div>
              </div>

              {/* Row 2: Date Range + Category + Payment Method */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="pe-date-from"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    From date
                  </label>
                  <input
                    id="pe-date-from"
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 tabular-figure focus:border-[#0D6E52]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pe-date-to"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    To date
                  </label>
                  <input
                    id="pe-date-to"
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, dateTo: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 tabular-figure focus:border-[#0D6E52]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pe-filter-category"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="pe-filter-category"
                    value={filters.category}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        category: e.target.value as 'all' | ExpenseCategory,
                      }))
                    }
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:border-[#0D6E52]"
                  >
                    <option value="all">All categories</option>
                    {ALL_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pe-filter-payment"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Payment method
                  </label>
                  <select
                    id="pe-filter-payment"
                    value={filters.paymentMethod}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        paymentMethod: e.target.value as 'all' | PaymentMethod,
                      }))
                    }
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:border-[#0D6E52]"
                  >
                    <option value="all">All payment methods</option>
                    {ALL_PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 3: Amount Range (INR) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="pe-min-amount"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Min amount (₹)
                  </label>
                  <input
                    id="pe-min-amount"
                    type="text"
                    inputMode="decimal"
                    value={filters.minAmountMajor}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        minAmountMajor: e.target.value,
                      }))
                    }
                    placeholder="0"
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 tabular-figure placeholder:text-slate-400 focus:border-[#0D6E52]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pe-max-amount"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Max amount (₹)
                  </label>
                  <input
                    id="pe-max-amount"
                    type="text"
                    inputMode="decimal"
                    value={filters.maxAmountMajor}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        maxAmountMajor: e.target.value,
                      }))
                    }
                    placeholder="No limit"
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 tabular-figure placeholder:text-slate-400 focus:border-[#0D6E52]"
                  />
                </div>
              </div>

              {hasInvertedDateRange && (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800"
                >
                  From date is later than To date. Swap or clear the date filter to see matching expenses.
                </div>
              )}

              {/* Filter Summary Footer */}
              <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Showing{' '}
                  <strong className="font-semibold text-slate-900 tabular-figure">
                    {filteredExpenses.length}
                  </strong>{' '}
                  of{' '}
                  <span className="tabular-figure">{expenses.length}</span>{' '}
                  {expenses.length === 1 ? 'expense' : 'expenses'} · Filtered total{' '}
                  <strong className="font-semibold text-slate-900 tabular-figure">
                    {formatMinorINR(filteredTotalMinor, settings.numberingStyle)}
                  </strong>
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs font-medium text-[#0D6E52] hover:underline cursor-pointer"
                  >
                    Reset all filters
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Empty States */}
          {expenses.length === 0 ? (
            <EmptyState
              title="No personal expenses yet"
              description="Record your first INR expense to start tracking spending across categories, payment methods, and dates. Everything is stored securely under your private account."
              actionLabel="Add First Expense"
              onAction={onOpenAddExpense}
              icon={<Wallet className="h-5 w-5" aria-hidden="true" />}
            />
          ) : filteredExpenses.length === 0 ? (
            <EmptyState
              title="No expenses match your filters"
              description="Try widening your date range, amount limits, or clearing the search and category filters."
              actionLabel="Reset All Filters"
              onAction={resetFilters}
            />
          ) : (
            <section className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th scope="col" className="py-3 pl-5 pr-3">Date</th>
                      <th scope="col" className="py-3 px-3">Description & Merchant</th>
                      <th scope="col" className="py-3 px-3">Category</th>
                      <th scope="col" className="py-3 px-3">Payment & Visibility</th>
                      <th scope="col" className="py-3 px-3 text-right">Amount</th>
                      <th scope="col" className="py-3 pl-3 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredExpenses.map((item) => {
                      const isConfirming = confirmDeleteId === item.id;
                      const isDeleting = deletingId === item.id;

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-3 pl-5 pr-3 text-xs text-slate-500 tabular-figure whitespace-nowrap">
                            {formatDisplayDate(item.expenseDate)}
                          </td>
                          <td className="py-3 px-3 max-w-[260px]">
                            <p className="font-medium text-slate-900 truncate">
                              {item.description}
                            </p>
                            {item.merchant && (
                              <p className="text-xs text-slate-500 truncate">
                                {item.merchant}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                            {item.category}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                            <span>{item.paymentMethod}</span>
                            <span className="text-slate-300" aria-hidden="true">
                              {' '}·{' '}
                            </span>
                            <span className="text-slate-500">
                              {item.visibility === 'household_ready'
                                ? 'Household ready'
                                : 'Private'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-slate-900 tabular-figure whitespace-nowrap">
                            {formatMinorINR(item.amountMinor, settings.numberingStyle)}
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleConfirmDelete(item.id)}
                                  className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer disabled:opacity-60"
                                >
                                  {isDeleting ? 'Deleting...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onEditExpense(item)}
                                  aria-label={`Edit ${item.description}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  aria-label={`Delete ${item.description}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Ledger */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredExpenses.map((item) => {
                  const isConfirming = confirmDeleteId === item.id;
                  const isDeleting = deletingId === item.id;
                  return (
                    <div key={item.id} className="px-4 py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {item.description}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {item.category}
                            {item.merchant ? ` · ${item.merchant}` : ''}
                          </p>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 tabular-figure whitespace-nowrap shrink-0">
                          {formatMinorINR(item.amountMinor, settings.numberingStyle)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate">
                          {item.paymentMethod} ·{' '}
                          <span className="tabular-figure">
                            {formatDisplayDate(item.expenseDate)}
                          </span>
                        </span>
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleConfirmDelete(item.id)}
                              className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                            >
                              {isDeleting ? 'Deleting...' : 'Confirm delete'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-xs text-slate-600 hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-3 shrink-0">
                            <button
                              type="button"
                              onClick={() => onEditExpense(item)}
                              className="text-xs font-medium text-[#0D6E52] hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
