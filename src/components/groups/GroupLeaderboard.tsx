import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info, Trophy } from 'lucide-react';
import type { NumberingStyle } from '../../types/finance';
import type { GroupLeaderboardEntry } from '../../utils/groupAnalytics';
import { getRoleLabel } from '../../utils/groupValidation';
import { formatMinorINR } from '../../utils/money';

interface GroupLeaderboardProps {
  entries: readonly GroupLeaderboardEntry[];
  currentUserId: string;
  selectedMemberId: string;
  currentPeriodLabel: string;
  previousPeriodShortLabel: string;
  numberingStyle: NumberingStyle;
  onSelectMember: (memberId: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function GroupLeaderboard({
  entries,
  currentUserId,
  selectedMemberId,
  currentPeriodLabel,
  previousPeriodShortLabel,
  numberingStyle,
  onSelectMember,
}: GroupLeaderboardProps) {
  const [expandedUserIds, setExpandedUserIds] = useState<Record<string, boolean>>({});

  const toggleExpanded = (userId: string) => {
    setExpandedUserIds((prev) => ({ ...prev, [userId]: !prev[userId] }));
  };

  const hasAnySpend = entries.some((entry) => entry.totalMinor > 0);

  return (
    <section
      aria-label="Shared expenditure leaderboard"
      className="bg-white border border-slate-200/90 rounded-xl overflow-hidden"
    >
      <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#0D6E52] shrink-0" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900">
              Shared Spending Leaderboard
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Member-level shared expenditure for {currentPeriodLabel} · Compared with{' '}
            {previousPeriodShortLabel}
          </p>
        </div>

        {selectedMemberId !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectMember('all')}
            className="text-xs font-medium text-[#0D6E52] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Show all members
          </button>
        )}
      </div>

      {/* Explicit Scope Disclaimer */}
      <div className="px-5 sm:px-6 py-2.5 bg-slate-50/80 border-b border-slate-100 flex items-start gap-2 text-xs text-slate-600">
        <Info className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
        <p className="leading-relaxed">
          Reflects <span className="font-medium text-slate-800">recorded shared expenditure in this group only</span>—not a member&apos;s private personal expenses, income, or overall financial life.
        </p>
      </div>

      {entries.length === 0 ? (
        <div className="px-6 py-8 text-center text-xs text-slate-500">
          No group members found for the current filter.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {entries.map((entry) => {
            const isSelf = entry.userId === currentUserId;
            const isSelected = selectedMemberId === entry.userId;
            const isExpanded = Boolean(expandedUserIds[entry.userId]);

            // Explicit text + color for period change (safe zero-denominator)
            let changeText = 'No change';
            let changeTone = 'text-slate-500';
            if (entry.previousTotalMinor === 0 && entry.totalMinor > 0) {
              changeText = `New (+${formatMinorINR(entry.totalMinor, numberingStyle)} vs ₹0)`;
              changeTone = 'text-slate-700';
            } else if (entry.previousTotalMinor === 0 && entry.totalMinor === 0) {
              changeText = 'No activity in either period';
              changeTone = 'text-slate-400';
            } else if (entry.changeMinor > 0) {
              changeText = `+${formatMinorINR(entry.changeMinor, numberingStyle)}${
                entry.changePercent !== null ? ` (+${entry.changePercent}%)` : ''
              }`;
              changeTone = 'text-amber-700';
            } else if (entry.changeMinor < 0) {
              changeText = `-${formatMinorINR(
                Math.abs(entry.changeMinor),
                numberingStyle
              )}${entry.changePercent !== null ? ` (${entry.changePercent}%)` : ''}`;
              changeTone = 'text-emerald-700';
            }

            const roleText =
              entry.role === 'former' ? 'Former Member' : getRoleLabel(entry.role);

            return (
              <div
                key={entry.userId}
                className={`px-5 sm:px-6 py-4 transition-colors ${
                  isSelected ? 'bg-[#0D6E52]/5' : 'hover:bg-slate-50/60'
                }`}
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-center">
                  {/* Rank & Identity */}
                  <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 text-xs font-semibold tabular-figure text-center shrink-0 ${
                        entry.totalMinor > 0 && entry.rank === 1
                          ? 'text-[#0D6E52]'
                          : 'text-slate-500'
                      }`}
                    >
                      {entry.totalMinor > 0 ? `#${entry.rank}` : '—'}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectMember(isSelected ? 'all' : entry.userId)
                      }
                      className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer group"
                      title={
                        isSelected
                          ? 'Clear member filter'
                          : `Filter analytics by ${entry.displayName}`
                      }
                    >
                      <span
                        className="h-8 w-8 rounded-full bg-[#132238] text-white flex items-center justify-center text-xs font-semibold shrink-0"
                        aria-hidden="true"
                      >
                        {getInitials(entry.displayName)}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 group-hover:text-[#0D6E52] truncate">
                          {entry.displayName}
                          {isSelf ? ' (You)' : ''}
                        </p>
                        <p className="text-xs text-slate-500">
                          {roleText} · {entry.expenseCount}{' '}
                          {entry.expenseCount === 1 ? 'expense' : 'expenses'}
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* Share of Group Bar */}
                  <div className="md:col-span-3 space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-slate-500">Group share</span>
                      <span className="font-semibold text-slate-900 tabular-figure">
                        {entry.sharePercent}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          entry.rank === 1 && entry.totalMinor > 0
                            ? 'bg-[#0D6E52]'
                            : 'bg-[#132238]'
                        }`}
                        style={{
                          width: `${
                            entry.totalMinor > 0
                              ? Math.max(4, entry.sharePercent)
                              : 0
                          }%`,
                        }}
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {/* Change vs Previous Period */}
                  <div className="md:col-span-3 md:text-right">
                    <p className="text-[11px] text-slate-500">
                      vs {previousPeriodShortLabel}
                    </p>
                    <p className={`mt-0.5 text-xs font-medium tabular-figure ${changeTone}`}>
                      {changeText}
                    </p>
                  </div>

                  {/* Total & Category Breakdown Toggle */}
                  <div className="md:col-span-2 flex md:flex-col items-center md:items-end justify-between gap-1">
                    <p className="text-sm font-semibold text-slate-900 tabular-figure whitespace-nowrap">
                      {formatMinorINR(entry.totalMinor, numberingStyle)}
                    </p>

                    {entry.categoryBreakdown.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => toggleExpanded(entry.userId)}
                        aria-expanded={isExpanded}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0D6E52] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        <span>
                          {isExpanded
                            ? 'Hide categories'
                            : `${entry.categoryBreakdown.length} ${
                                entry.categoryBreakdown.length === 1
                                  ? 'category'
                                  : 'categories'
                              }`}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {hasAnySpend ? 'No entries' : '—'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Inline Compact Top Categories Preview (always scannable) or Expanded Breakdown */}
                {entry.categoryBreakdown.length > 0 && !isExpanded && (
                  <div className="mt-2.5 md:pl-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span>Top categories:</span>
                    {entry.categoryBreakdown.slice(0, 3).map((cat, idx) => (
                      <span key={cat.category} className="tabular-figure">
                        {idx > 0 ? '· ' : ''}
                        <span className="text-slate-700 font-medium">
                          {cat.category}
                        </span>{' '}
                        {formatMinorINR(cat.amountMinor, numberingStyle)} (
                        {cat.shareOfMemberPercent}%)
                      </span>
                    ))}
                  </div>
                )}

                {isExpanded && entry.categoryBreakdown.length > 0 && (
                  <div className="mt-3 md:pl-10 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                    {entry.categoryBreakdown.map((cat) => (
                      <div key={cat.category} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-800 truncate">
                            {cat.category}
                          </span>
                          <span className="tabular-figure text-slate-700 whitespace-nowrap shrink-0">
                            {formatMinorINR(cat.amountMinor, numberingStyle)} ·{' '}
                            <span className="text-slate-500">
                              {cat.shareOfMemberPercent}%
                            </span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-slate-500"
                            style={{
                              width: `${Math.max(4, cat.shareOfMemberPercent)}%`,
                            }}
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
