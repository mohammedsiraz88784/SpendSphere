import React from 'react';
import type { NumberingStyle } from '../../types/finance';
import type { FinancialImpactResult } from '../../utils/financialSimulator';
import { formatMinorINR } from '../../utils/money';

interface SpendingImpactChartProps {
  category: string;
  impact: FinancialImpactResult;
  numberingStyle: NumberingStyle;
}

export function SpendingImpactChart({
  category,
  impact,
  numberingStyle,
}: SpendingImpactChartProps) {
  const baseline = impact.baselineMonthlyMinor;
  const revised = impact.revisedMonthlyMinor;
  const savings = impact.monthlySavingsMinor;

  const revisedPctWidth =
    baseline > 0 ? Math.max(0, Math.round((revised / baseline) * 100)) : 0;
  const savingsPctWidth =
    baseline > 0 ? Math.max(0, 100 - revisedPctWidth) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Current vs. Projected Spending · {category}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Hypothetical comparison showing retained spend versus potential savings
          </p>
        </div>
        <span className="text-xs font-medium text-[#0D6E52] tabular-figure whitespace-nowrap">
          -{impact.reductionPercent}% hypothetical adjustment
        </span>
      </div>

      {/* Accessible SVG Comparison Visual */}
      <svg
        viewBox="0 0 600 162"
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={`Comparison for ${category}: current monthly spend ${formatMinorINR(
          baseline,
          numberingStyle
        )} versus projected monthly spend ${formatMinorINR(
          revised,
          numberingStyle
        )}, saving ${formatMinorINR(savings, numberingStyle)} per month and ${formatMinorINR(
          impact.annualSavingsMinor,
          numberingStyle
        )} per year`}
      >
        {/* Row 1: Current Baseline Monthly */}
        <text
          x={0}
          y={18}
          className="fill-slate-600 text-[12px] font-medium"
        >
          Current monthly baseline
        </text>
        <text
          x={600}
          y={18}
          textAnchor="end"
          className="fill-slate-900 text-[12px] font-semibold"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          {formatMinorINR(baseline, numberingStyle)} / mo
        </text>
        <rect
          x={0}
          y={28}
          width={600}
          height={26}
          rx={6}
          fill="#132238"
        />

        {/* Row 2: Projected Monthly (Revised Spend + Dashed Hypothetical Savings Gap) */}
        <text
          x={0}
          y={84}
          className="fill-slate-600 text-[12px] font-medium"
        >
          Projected monthly after -{impact.reductionPercent}% reduction
        </text>
        <text
          x={600}
          y={84}
          textAnchor="end"
          className="fill-[#0D6E52] text-[12px] font-semibold"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          {formatMinorINR(revised, numberingStyle)} / mo
        </text>

        {/* Full background track */}
        <rect
          x={0}
          y={94}
          width={600}
          height={26}
          rx={6}
          fill="#F1F5F9"
        />

        {/* Projected Spend Segment */}
        {revisedPctWidth > 0 && (
          <rect
            x={0}
            y={94}
            width={Math.max(6, (revisedPctWidth / 100) * 600)}
            height={26}
            rx={6}
            fill="#0D6E52"
          />
        )}

        {/* Hypothetical Savings Segment (Dashed outline to visually distinguish hypothetical savings from spend) */}
        {savingsPctWidth > 0 && (
          <rect
            x={(revisedPctWidth / 100) * 600 + (revisedPctWidth > 0 ? 4 : 0)}
            y={95}
            width={Math.max(
              0,
              (savingsPctWidth / 100) * 600 - (revisedPctWidth > 0 ? 5 : 1)
            )}
            height={24}
            rx={5}
            fill="#ECFDF5"
            stroke="#0D6E52"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
        )}

        {/* Footer Annual Callout inside SVG */}
        <line x1={0} y1={136} x2={600} y2={136} stroke="#E2E8F0" strokeWidth={1} />
        <text
          x={0}
          y={156}
          className="fill-slate-600 text-[11px]"
        >
          12-month baseline:{' '}
          {formatMinorINR(impact.annualBaselineMinor, numberingStyle)} → Projected:{' '}
          {formatMinorINR(impact.revisedAnnualMinor, numberingStyle)}
        </text>
        <text
          x={600}
          y={156}
          textAnchor="end"
          className="fill-[#0D6E52] text-[11px] font-semibold"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          Est. annual savings: {formatMinorINR(impact.annualSavingsMinor, numberingStyle)}
        </text>
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#132238]" aria-hidden="true" />
          <span>Current baseline</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#0D6E52]" aria-hidden="true" />
          <span>Revised projected spend</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 rounded-xs bg-emerald-50 border border-dashed border-[#0D6E52]"
            aria-hidden="true"
          />
          <span>Hypothetical savings ({formatMinorINR(savings, numberingStyle)}/mo)</span>
        </span>
      </div>
    </div>
  );
}
