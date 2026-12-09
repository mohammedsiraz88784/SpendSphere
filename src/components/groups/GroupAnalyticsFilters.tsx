import React from 'react';
import { Calendar, RotateCcw } from 'lucide-react';
import { ALL_CATEGORIES } from '../../data/illustrativeData';
import type { ExpenseCategory, GroupMemberRecord } from '../../types/finance';
import type {
  DateRangeWindow,
  GroupAnalyticsFilterState,
  GroupPeriodPreset,
} from '../../utils/groupAnalytics';

interface GroupAnalyticsFiltersProps {
  filters: GroupAnalyticsFilterState;
  members: readonly GroupMemberRecord[];
  currentWindow: DateRangeWindow;
  previousWindow: DateRangeWindow;
  dateWindowError: string | null;
  hasCustomFilters: boolean;
  onChange: (next: GroupAnalyticsFilterState) => void;
  onReset: () => void;
}

const PERIOD_OPTIONS: Array<{ id: GroupPeriodPreset; label: string }> = [
  { id: 'current_month', label: 'Current Month' },
  { id: 'previous_month', label: 'Previous Month' },
  { id: 'custom', label: 'Custom Range' },
];

export function GroupAnalyticsFilters({
  filters,
  members,
  currentWindow,
  previousWindow,
  dateWindowError,
  hasCustomFilters,
  onChange,
  onReset,
}: GroupAnalyticsFiltersProps) {
  return (
    <section
      aria-label="Group analytics filters"
      className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Segmented Period Selector */}
        <div
          role="group"
          aria-label="Reporting period"
          className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start max-w-full overflow-x-auto"
        >
          {PERIOD_OPTIONS.map((opt) => {
            const active = filters.periodPreset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onChange({
                    ...filters,
                    periodPreset: opt.id,
                  })
                }
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Category & Member Dropdowns */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label
              htmlFor="group-filter-category"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Category
            </label>
            <select
              id="group-filter-category"
              value={filters.category}
              onChange={(e) =>
                onChange({
                  ...filters,
                  category: e.target.value as 'all' | ExpenseCategory,
                })
              }
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:border-[#0D6E52] focus:outline-none"
            >
              <option value="all">All categories</option>
              {ALL_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="group-filter-member"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Member
            </label>
            <select
              id="group-filter-member"
              value={filters.memberId}
              onChange={(e) =>
                onChange({
                  ...filters,
                  memberId: e.target.value,
                })
              }
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:border-[#0D6E52] focus:outline-none"
            >
              <option value="all">All members</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.displayName}
                </option>
              ))}
            </select>
          </div>

          {hasCustomFilters && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Custom Date Range Inputs */}
      {filters.periodPreset === 'custom' && (
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="group-custom-start"
              className="block text-[11px] font-medium text-slate-600 mb-1"
            >
              From date
            </label>
            <input
              id="group-custom-start"
              type="date"
              value={filters.customStartDate}
              onChange={(e) =>
                onChange({
                  ...filters,
                  customStartDate: e.target.value,
                })
              }
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 tabular-figure focus:border-[#0D6E52] focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="group-custom-end"
              className="block text-[11px] font-medium text-slate-600 mb-1"
            >
              To date
            </label>
            <input
              id="group-custom-end"
              type="date"
              value={filters.customEndDate}
              onChange={(e) =>
                onChange({
                  ...filters,
                  customEndDate: e.target.value,
                })
              }
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 tabular-figure focus:border-[#0D6E52] focus:outline-none"
            />
          </div>
          {dateWindowError && (
            <p role="alert" className="text-xs font-medium text-red-700 pb-2">
              {dateWindowError}
            </p>
          )}
        </div>
      )}

      {/* Active Period & Comparison Baseline Summary */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="inline-flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span>
            Active period:{' '}
            <span className="font-medium text-slate-800">
              {currentWindow.label}
            </span>{' '}
            <span className="tabular-figure">({currentWindow.days}d)</span>
          </span>
        </div>
        <span>
          Compared with previous equivalent period:{' '}
          <span className="font-medium text-slate-700">
            {previousWindow.label}
          </span>
        </span>
      </div>
    </section>
  );
}
