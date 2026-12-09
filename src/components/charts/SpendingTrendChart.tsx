import React, { useState } from 'react';
import type { MonthlyTrendPoint, NumberingStyle } from '../../types/finance';
import { formatCompactINR, formatINR } from '../../utils/format';

interface SpendingTrendChartProps {
  data: MonthlyTrendPoint[];
  numberingStyle: NumberingStyle;
}

export function SpendingTrendChart({ data, numberingStyle }: SpendingTrendChartProps) {
  const [activeIndex, setActiveIndex] = useState<number>(data.length - 1);

  if (data.length === 0) {
    return null;
  }

  const maxTotal = Math.max(
    ...data.map((point) => point.personal + point.shared),
    10000
  );
  // Round ceiling up to nearest 20,000 for clean axis gridlines
  const yMax = Math.ceil(maxTotal / 20000) * 20000;
  const gridSteps = [0, 0.25, 0.5, 0.75, 1];
  const activePoint = data[activeIndex] ?? data[data.length - 1];
  const activeTotal = activePoint.personal + activePoint.shared;

  return (
    <div>
      {/* Interactive readout header */}
      <div className="flex flex-wrap items-baseline justify-between gap-4 pb-5 border-b border-slate-100">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Selected month · {activePoint.month} 2026
          </p>
          <p className="mt-1 text-xl font-semibold text-slate-900 tabular-figure">
            {formatINR(activeTotal, numberingStyle)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#0D6E52]" aria-hidden="true" />
            <span>
              Shared:{' '}
              <strong className="font-medium text-slate-900 tabular-figure">
                {formatINR(activePoint.shared, numberingStyle)}
              </strong>
            </span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#132238]" aria-hidden="true" />
            <span>
              Personal:{' '}
              <strong className="font-medium text-slate-900 tabular-figure">
                {formatINR(activePoint.personal, numberingStyle)}
              </strong>
            </span>
          </span>
        </div>
      </div>

      {/* Accessible responsive SVG stacked column chart */}
      <div className="mt-5">
        <svg
          viewBox="0 0 600 230"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label="Six-month spending trend comparing shared household and personal expenditure in Indian Rupees"
        >
          {/* Horizontal gridlines & Y-axis labels */}
          {gridSteps.map((step) => {
            const value = yMax * step;
            const y = 190 - step * 168;
            return (
              <g key={step}>
                <line
                  x1={52}
                  y1={y}
                  x2={588}
                  y2={y}
                  stroke="#E8EDF2"
                  strokeWidth={1}
                />
                <text
                  x={44}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[11px]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {formatCompactINR(value)}
                </text>
              </g>
            );
          })}

          {/* Stacked columns per month */}
          {data.map((point, index) => {
            const slotWidth = (588 - 64) / data.length;
            const barWidth = Math.min(44, slotWidth * 0.52);
            const centerX = 64 + slotWidth * index + slotWidth / 2;
            const x = centerX - barWidth / 2;

            const sharedHeight = (point.shared / yMax) * 168;
            const personalHeight = (point.personal / yMax) * 168;
            const sharedY = 190 - sharedHeight;
            const personalY = sharedY - personalHeight;
            const isSelected = index === activeIndex;

            return (
              <g
                key={point.month}
                className="cursor-pointer focus:outline-none"
                tabIndex={0}
                role="button"
                aria-label={`${point.month}: Shared ${formatINR(point.shared, numberingStyle)}, Personal ${formatINR(point.personal, numberingStyle)}`}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onClick={() => setActiveIndex(index)}
              >
                {/* Subtle hover column highlight */}
                <rect
                  x={centerX - slotWidth * 0.42}
                  y={16}
                  width={slotWidth * 0.84}
                  height={176}
                  rx={6}
                  fill={isSelected ? '#F1F5F9' : 'transparent'}
                />
                {/* Shared segment (bottom) */}
                <rect
                  x={x}
                  y={sharedY}
                  width={barWidth}
                  height={Math.max(2, sharedHeight)}
                  rx={3}
                  fill="#0D6E52"
                  opacity={isSelected ? 1 : 0.78}
                />
                {/* Personal segment (top) */}
                <rect
                  x={x}
                  y={personalY - 2}
                  width={barWidth}
                  height={Math.max(2, personalHeight)}
                  rx={3}
                  fill="#132238"
                  opacity={isSelected ? 1 : 0.78}
                />
                {/* Month label */}
                <text
                  x={centerX}
                  y={214}
                  textAnchor="middle"
                  className={
                    isSelected
                      ? 'fill-slate-900 text-[12px] font-semibold'
                      : 'fill-slate-500 text-[12px]'
                  }
                >
                  {point.month}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
