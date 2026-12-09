import React, { useMemo, useState } from 'react';
import type { NumberingStyle } from '../../types/finance';
import type {
  DailyTrendPoint,
  MonthlyExpenseTrendPoint,
} from '../../utils/expenseAnalytics';
import { formatCompactMinorINR, formatMinorINR } from '../../utils/money';

interface PersonalTrendChartProps {
  dailyTrends: DailyTrendPoint[];
  monthlyTrends: MonthlyExpenseTrendPoint[];
  numberingStyle: NumberingStyle;
  initialMode?: 'daily' | 'monthly';
  scopeDescription?: string;
}

export function PersonalTrendChart({
  dailyTrends,
  monthlyTrends,
  numberingStyle,
  initialMode = 'daily',
  scopeDescription = 'personal spending',
}: PersonalTrendChartProps) {
  const [mode, setMode] = useState<'daily' | 'monthly'>(initialMode);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const series = useMemo(
    () =>
      mode === 'daily'
        ? dailyTrends.map((d) => ({
            key: d.date,
            label: d.label,
            shortLabel: d.label.split(' ')[0],
            amountMinor: d.amountMinor,
            count: d.count,
          }))
        : monthlyTrends.map((m) => ({
            key: m.monthKey,
            label: m.label,
            shortLabel: m.label,
            amountMinor: m.amountMinor,
            count: m.count,
          })),
    [mode, dailyTrends, monthlyTrends]
  );

  const defaultActiveIndex = useMemo(() => {
    for (let i = series.length - 1; i >= 0; i -= 1) {
      if (series[i].amountMinor > 0) return i;
    }
    return Math.max(0, series.length - 1);
  }, [series]);

  const activeIdx =
    selectedIndex !== null && selectedIndex < series.length
      ? selectedIndex
      : defaultActiveIndex;
  const activePoint = series[activeIdx];

  const maxMinor = Math.max(...series.map((p) => p.amountMinor), 10000); // Min ₹100 ceiling
  const yCeiling = Math.ceil(maxMinor / 50000) * 50000 || 50000;
  const gridSteps = [0, 0.25, 0.5, 0.75, 1];

  const handleModeSwitch = (nextMode: 'daily' | 'monthly') => {
    setMode(nextMode);
    setSelectedIndex(null);
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {mode === 'daily' ? 'Selected day' : 'Selected month'} ·{' '}
            {activePoint?.label ?? '—'}
          </p>
          <div className="mt-1 flex items-baseline gap-2.5">
            <p className="text-xl font-semibold text-slate-900 tabular-figure">
              {formatMinorINR(activePoint?.amountMinor ?? 0, numberingStyle)}
            </p>
            <span className="text-xs text-slate-500">
              {activePoint?.count ?? 0}{' '}
              {activePoint?.count === 1 ? 'expense' : 'expenses'}
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label="Spending trend granularity"
          className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0"
        >
          <button
            type="button"
            onClick={() => handleModeSwitch('daily')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'daily'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily (14d)
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('monthly')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'monthly'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly (6m)
          </button>
        </div>
      </div>

      <div className="mt-5">
        <svg
          viewBox="0 0 600 226"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label={
            mode === 'daily'
              ? `Daily ${scopeDescription} trend over the last 14 days in Indian Rupees`
              : `Monthly ${scopeDescription} trend over the last 6 months in Indian Rupees`
          }
        >
          {gridSteps.map((step) => {
            const valMinor = Math.round(yCeiling * step);
            const y = 186 - step * 164;
            return (
              <g key={step}>
                <line
                  x1={56}
                  y1={y}
                  x2={588}
                  y2={y}
                  stroke="#E8EDF2"
                  strokeWidth={1}
                />
                <text
                  x={48}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[11px]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {formatCompactMinorINR(valMinor)}
                </text>
              </g>
            );
          })}

          {series.map((point, index) => {
            const plotWidth = 588 - 64;
            const slotWidth = plotWidth / Math.max(1, series.length);
            const barWidth =
              mode === 'daily'
                ? Math.min(22, slotWidth * 0.58)
                : Math.min(44, slotWidth * 0.5);
            const centerX = 64 + slotWidth * index + slotWidth / 2;
            const x = centerX - barWidth / 2;

            const barHeight =
              point.amountMinor > 0
                ? Math.max(4, (point.amountMinor / yCeiling) * 164)
                : 2;
            const y = 186 - barHeight;
            const isSelected = index === activeIdx;
            const showAxisLabel =
              mode === 'monthly' || index % 2 === 0 || index === series.length - 1;

            return (
              <g
                key={point.key}
                className="cursor-pointer focus:outline-none"
                tabIndex={0}
                role="button"
                aria-label={`${point.label}: ${formatMinorINR(
                  point.amountMinor,
                  numberingStyle
                )} (${point.count} expenses)`}
                onMouseEnter={() => setSelectedIndex(index)}
                onFocus={() => setSelectedIndex(index)}
                onClick={() => setSelectedIndex(index)}
              >
                <rect
                  x={centerX - slotWidth * 0.44}
                  y={16}
                  width={slotWidth * 0.88}
                  height={172}
                  rx={6}
                  fill={isSelected ? '#F1F5F9' : 'transparent'}
                />
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx={3}
                  fill={point.amountMinor > 0 ? '#0D6E52' : '#CBD5E1'}
                  opacity={isSelected ? 1 : 0.78}
                />
                {showAxisLabel && (
                  <text
                    x={centerX}
                    y={210}
                    textAnchor="middle"
                    className={
                      isSelected
                        ? 'fill-slate-900 text-[11px] font-semibold'
                        : 'fill-slate-500 text-[11px]'
                    }
                  >
                    {point.shortLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
