import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Info,
  Layers,
} from 'lucide-react';
import type { GroupInsight } from '../../utils/groupAnalytics';

interface GroupInsightsPanelProps {
  insights: readonly GroupInsight[];
  periodLabel: string;
}

export function GroupInsightsPanel({
  insights,
  periodLabel,
}: GroupInsightsPanelProps) {
  return (
    <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-baseline justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Deterministic Spending Insights
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Computed directly from stored shared expenses for {periodLabel}
          </p>
        </div>
        <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
          Formula-verified
        </span>
      </div>

      {insights.length === 0 ? (
        <div className="px-5 py-6 text-xs text-slate-500 leading-relaxed">
          No shared expenses match the selected period and filters yet. Add shared
          expenses to generate period-over-period comparisons, top category shares,
          and member spending shifts.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {insights.map((insight) => {
            const severityTone: Record<GroupInsight['severity'], string> = {
              info: 'text-slate-600',
              positive: 'text-emerald-700',
              caution: 'text-amber-700',
              negative: 'text-red-700',
            };

            const IconComponent =
              insight.severity === 'negative' || insight.severity === 'caution'
                ? insight.kind === 'budget_status'
                  ? AlertTriangle
                  : ArrowUpRight
                : insight.severity === 'positive'
                ? ArrowDownRight
                : insight.kind === 'top_category'
                ? Layers
                : Info;

            return (
              <div
                key={insight.id}
                className="px-5 py-3.5 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <IconComponent
                    className={`h-4 w-4 mt-0.5 shrink-0 ${severityTone[insight.severity]}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 leading-snug">
                      {insight.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      {insight.detail}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p
                    className={`text-xs font-semibold tabular-figure whitespace-nowrap ${severityTone[insight.severity]}`}
                  >
                    {insight.metricLabel}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 whitespace-nowrap">
                    {insight.badgeLabel}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
