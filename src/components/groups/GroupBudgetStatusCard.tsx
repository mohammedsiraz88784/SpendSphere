import React from 'react';
import { Settings, Target } from 'lucide-react';
import type { NumberingStyle } from '../../types/finance';
import type { GroupBudgetStatus } from '../../utils/groupAnalytics';
import { formatMinorINR } from '../../utils/money';

interface GroupBudgetStatusCardProps {
  budgetStatus: GroupBudgetStatus | null;
  numberingStyle: NumberingStyle;
  isOwner: boolean;
  periodLabel: string;
  onOpenSettings: () => void;
}

export function GroupBudgetStatusCard({
  budgetStatus,
  numberingStyle,
  isOwner,
  periodLabel,
  onOpenSettings,
}: GroupBudgetStatusCardProps) {
  if (!budgetStatus) {
    return (
      <div className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Group Budget Status
            </h3>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              No monthly shared budget target has been configured for this group yet.
              {isOwner
                ? ' Set a monthly pool target in Group Settings to track utilization and threshold alerts.'
                : ' Ask the group Owner to configure a monthly pool target in Group Settings.'}
            </p>
          </div>
          <Target className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
        </div>

        {isOwner && (
          <div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Set Monthly Budget Target</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  const barWidth = Math.min(100, Math.max(budgetStatus.spentMinor > 0 ? 3 : 0, budgetStatus.utilizationPercent));

  const statusMeta =
    budgetStatus.status === 'exceeded'
      ? {
          label: 'Over target',
          textTone: 'text-red-700',
          barColor: 'bg-red-600',
        }
      : budgetStatus.status === 'approaching'
      ? {
          label: 'Approaching limit',
          textTone: 'text-amber-700',
          barColor: 'bg-amber-500',
        }
      : {
          label: 'Within target',
          textTone: 'text-emerald-700',
          barColor: 'bg-[#0D6E52]',
        };

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Group Budget Status
            </h3>
            <span className={`text-xs font-medium ${statusMeta.textTone}`}>
              · {statusMeta.label}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {periodLabel}
            {budgetStatus.isProrated
              ? ` · Prorated ${budgetStatus.periodDays}-day share of ${formatMinorINR(
                  budgetStatus.monthlyTargetMinor,
                  numberingStyle
                )}/mo target`
              : ` · Alert threshold at ${budgetStatus.warningThresholdPercent}%`}
          </p>
        </div>

        {isOwner && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-xs font-medium text-[#0D6E52] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Adjust target
          </button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div
          className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden"
          role="progressbar"
          aria-label="Group budget utilization"
          aria-valuenow={Math.min(100, budgetStatus.utilizationPercent)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`h-full rounded-full ${statusMeta.barColor} transition-all duration-200`}
            style={{ width: `${barWidth}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-3 pt-1">
          <div>
            <p className="text-[11px] text-slate-500">Recorded Shared</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-figure">
              {formatMinorINR(budgetStatus.spentMinor, numberingStyle)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">
              {budgetStatus.isProrated ? 'Prorated Target' : 'Monthly Target'}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-figure">
              {formatMinorINR(budgetStatus.effectiveTargetMinor, numberingStyle)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">
              {budgetStatus.overageMinor > 0 ? 'Exceeded By' : 'Remaining'}
            </p>
            <p
              className={`mt-0.5 text-sm font-semibold tabular-figure ${
                budgetStatus.overageMinor > 0
                  ? 'text-red-700'
                  : 'text-emerald-700'
              }`}
            >
              {budgetStatus.overageMinor > 0
                ? formatMinorINR(budgetStatus.overageMinor, numberingStyle)
                : formatMinorINR(budgetStatus.remainingMinor, numberingStyle)}
            </p>
          </div>
        </div>
      </div>

      {budgetStatus.isFilteredSubset && (
        <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          Budget utilization always reflects full group shared spending for the active
          period, regardless of category or member filters.
        </p>
      )}
    </div>
  );
}
