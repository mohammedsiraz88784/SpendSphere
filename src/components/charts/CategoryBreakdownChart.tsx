import React from 'react';
import type { NumberingStyle } from '../../types/finance';
import { formatINR } from '../../utils/format';
import { formatMinorINR } from '../../utils/money';

export interface CategoryBreakdownItem {
  category: string;
  amount: number;
  sharePercent: number;
  momDeltaPercent?: number;
  scopeLabel?: string;
}

interface CategoryBreakdownChartProps {
  items: CategoryBreakdownItem[];
  numberingStyle: NumberingStyle;
  isMinorUnits?: boolean;
  comparisonLabel?: string;
}

export function CategoryBreakdownChart({
  items,
  numberingStyle,
  isMinorUnits = false,
  comparisonLabel = 'last month',
}: CategoryBreakdownChartProps) {
  const maxAmount = Math.max(...items.map((item) => item.amount), 1);

  return (
    <div className="space-y-4">
      {items.map((item, idx) => {
        const barWidthPercent = Math.max(4, Math.round((item.amount / maxAmount) * 100));
        const barTone = idx === 0 ? 'bg-[#132238]' : idx === 1 ? 'bg-[#0D6E52]' : 'bg-slate-400';

        return (
          <div key={item.category} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <div className="min-w-0 flex items-baseline gap-2">
                <span className="font-medium text-slate-900 truncate">
                  {item.category}
                </span>
                {item.scopeLabel && (
                  <span className="text-xs text-slate-500 shrink-0">
                    {item.scopeLabel}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2.5 shrink-0">
                <span className="text-sm font-medium text-slate-900 tabular-figure">
                  {isMinorUnits
                    ? formatMinorINR(item.amount, numberingStyle)
                    : formatINR(item.amount, numberingStyle)}
                </span>
                <span className="text-xs text-slate-500 tabular-figure w-10 text-right">
                  {item.sharePercent}%
                </span>
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full ${barTone} transition-transform duration-200`}
                style={{ width: `${barWidthPercent}%` }}
                aria-hidden="true"
              />
            </div>
            {typeof item.momDeltaPercent === 'number' && (
              <p className="text-xs text-slate-500">
                {item.momDeltaPercent > 0
                  ? `+${item.momDeltaPercent}% vs ${comparisonLabel}`
                  : item.momDeltaPercent < 0
                  ? `${item.momDeltaPercent}% vs ${comparisonLabel}`
                  : `Unchanged vs ${comparisonLabel}`}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
