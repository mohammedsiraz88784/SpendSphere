import React from 'react';

interface MetricCardProps {
  label: string;
  value: string;
  context: string;
  tone?: 'default' | 'positive' | 'caution' | 'negative';
  subtext?: string;
}

export function MetricCard({
  label,
  value,
  context,
  tone = 'default',
  subtext,
}: MetricCardProps) {
  const toneColor: Record<NonNullable<MetricCardProps['tone']>, string> = {
    default: 'text-slate-600',
    positive: 'text-emerald-700',
    caution: 'text-amber-700',
    negative: 'text-red-700',
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between min-h-[126px]">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[13px] font-medium text-slate-600">{label}</p>
        {subtext && (
          <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            {subtext}
          </span>
        )}
      </div>
      <p className="mt-2.5 text-2xl sm:text-[26px] font-semibold tracking-tight text-slate-900 tabular-figure leading-none">
        {value}
      </p>
      <p className={`mt-3 text-xs font-medium ${toneColor[tone]}`}>{context}</p>
    </div>
  );
}
