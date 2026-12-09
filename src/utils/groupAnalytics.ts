import type {
  ExpenseCategory,
  ExpenseGroup,
  GroupMemberRecord,
  GroupRole,
  NumberingStyle,
  SharedGroupExpense,
} from '../types/finance';
import {
  isValidIsoDate,
  type DailyTrendPoint,
  type MonthlyExpenseTrendPoint,
} from './expenseAnalytics';
import { formatMinorINR } from './money';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type GroupPeriodPreset = 'current_month' | 'previous_month' | 'custom';

export interface GroupAnalyticsFilterState {
  periodPreset: GroupPeriodPreset;
  customStartDate: string; // YYYY-MM-DD
  customEndDate: string; // YYYY-MM-DD
  category: 'all' | ExpenseCategory;
  memberId: 'all' | string;
}

export interface DateRangeWindow {
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  days: number;
  label: string;
  shortLabel: string;
  isCalendarMonth: boolean;
  monthKey?: string; // YYYY-MM
}

export interface ResolvedDateWindows {
  valid: boolean;
  error: string | null;
  current: DateRangeWindow;
  previous: DateRangeWindow;
}

export interface MemberCategoryShare {
  category: ExpenseCategory;
  amountMinor: number;
  count: number;
  shareOfMemberPercent: number;
}

export interface GroupLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  role: GroupRole | 'former';
  isCurrentMember: boolean;
  totalMinor: number;
  previousTotalMinor: number;
  changeMinor: number;
  changePercent: number | null; // null when previousTotalMinor === 0
  sharePercent: number; // 0 when group total === 0
  expenseCount: number;
  categoryBreakdown: MemberCategoryShare[];
}

export interface GroupCategorySummary {
  category: ExpenseCategory;
  amountMinor: number;
  previousAmountMinor: number;
  changeMinor: number;
  changePercent: number | null;
  count: number;
  sharePercent: number;
}

export interface GroupBudgetStatus {
  monthlyTargetMinor: number;
  effectiveTargetMinor: number;
  spentMinor: number;
  remainingMinor: number;
  overageMinor: number;
  utilizationPercent: number;
  warningThresholdPercent: number;
  status: 'on_track' | 'approaching' | 'exceeded';
  isProrated: boolean;
  periodDays: number;
  isFilteredSubset: boolean;
}

export interface GroupInsight {
  id: string;
  kind: 'period_change' | 'top_category' | 'budget_status' | 'member_shift';
  severity: 'info' | 'positive' | 'caution' | 'negative';
  badgeLabel: string;
  title: string;
  detail: string;
  metricLabel: string;
}

export interface GroupAnalyticsResult {
  dateWindowValid: boolean;
  dateWindowError: string | null;
  currentWindow: DateRangeWindow;
  previousWindow: DateRangeWindow;
  deduplicatedRecordCount: number;
  duplicateIdsIgnored: number;
  nonGroupRecordsExcluded: number;
  totalSharedMinor: number;
  groupPeriodTotalMinor: number;
  previousPeriodTotalMinor: number;
  periodChangeMinor: number;
  periodChangePercent: number | null;
  transactionCount: number;
  averageExpenseMinor: number;
  highestSpendingMember: GroupLeaderboardEntry | null;
  highestSpendingCategory: GroupCategorySummary | null;
  leaderboard: GroupLeaderboardEntry[];
  categoryBreakdown: GroupCategorySummary[];
  monthlyTrends: MonthlyExpenseTrendPoint[];
  dailyTrends: DailyTrendPoint[];
  budgetStatus: GroupBudgetStatus | null;
  insights: GroupInsight[];
  filteredExpenses: SharedGroupExpense[];
}

// ------------------------------------------------------------------
// UTC Calendar Date Helpers (DST- & Timezone-Safe)
// ------------------------------------------------------------------

function parseIsoToUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map((n) => Number.parseInt(n, 10));
  return Date.UTC(y, m - 1, d);
}

function utcMsToIso(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatUtcDayMonth(iso: string, includeYear = false): string {
  const dt = new Date(parseIsoToUtcMs(iso));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

function formatUtcMonthLabel(
  year: number,
  monthIndex0: number,
  monthFormat: 'long' | 'short'
): string {
  const dt = new Date(Date.UTC(year, monthIndex0, 1));
  return dt.toLocaleDateString('en-IN', {
    month: monthFormat,
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function getCalendarMonthWindow(
  year: number,
  monthIndex0: number
): DateRangeWindow {
  const startMs = Date.UTC(year, monthIndex0, 1);
  const endMs = Date.UTC(year, monthIndex0 + 1, 0);
  const startDt = new Date(startMs);
  const resolvedYear = startDt.getUTCFullYear();
  const resolvedMonth = startDt.getUTCMonth();
  const days = Math.round((endMs - startMs) / MS_PER_DAY) + 1;
  const monthKey = `${resolvedYear}-${String(resolvedMonth + 1).padStart(2, '0')}`;

  return {
    startDate: utcMsToIso(startMs),
    endDate: utcMsToIso(endMs),
    days,
    label: formatUtcMonthLabel(resolvedYear, resolvedMonth, 'long'),
    shortLabel: formatUtcMonthLabel(resolvedYear, resolvedMonth, 'short'),
    isCalendarMonth: true,
    monthKey,
  };
}

export function createDefaultGroupFilters(
  referenceDate: Date = new Date()
): GroupAnalyticsFilterState {
  const currentMonth = getCalendarMonthWindow(
    referenceDate.getFullYear(),
    referenceDate.getMonth()
  );
  return {
    periodPreset: 'current_month',
    customStartDate: currentMonth.startDate,
    customEndDate: currentMonth.endDate,
    category: 'all',
    memberId: 'all',
  };
}

/**
 * Resolves the active reporting period and its exact non-overlapping previous
 * equivalent period using UTC calendar arithmetic.
 */
export function resolveGroupDateWindows(
  filter: Pick<
    GroupAnalyticsFilterState,
    'periodPreset' | 'customStartDate' | 'customEndDate'
  >,
  referenceDate: Date = new Date()
): ResolvedDateWindows {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth();

  if (filter.periodPreset === 'current_month') {
    return {
      valid: true,
      error: null,
      current: getCalendarMonthWindow(refYear, refMonth),
      previous: getCalendarMonthWindow(refYear, refMonth - 1),
    };
  }

  if (filter.periodPreset === 'previous_month') {
    return {
      valid: true,
      error: null,
      current: getCalendarMonthWindow(refYear, refMonth - 1),
      previous: getCalendarMonthWindow(refYear, refMonth - 2),
    };
  }

  // Custom date range
  const fallbackCurrent = getCalendarMonthWindow(refYear, refMonth);
  const fallbackPrevious = getCalendarMonthWindow(refYear, refMonth - 1);

  if (
    !isValidIsoDate(filter.customStartDate) ||
    !isValidIsoDate(filter.customEndDate)
  ) {
    return {
      valid: false,
      error: 'Select valid start and end dates for the custom range.',
      current: fallbackCurrent,
      previous: fallbackPrevious,
    };
  }

  const startMs = parseIsoToUtcMs(filter.customStartDate);
  const endMs = parseIsoToUtcMs(filter.customEndDate);

  if (startMs > endMs) {
    return {
      valid: false,
      error: 'Start date must be on or before the end date.',
      current: fallbackCurrent,
      previous: fallbackPrevious,
    };
  }

  const days = Math.round((endMs - startMs) / MS_PER_DAY) + 1;
  const sameYear =
    filter.customStartDate.slice(0, 4) === filter.customEndDate.slice(0, 4);

  const currentLabel =
    filter.customStartDate === filter.customEndDate
      ? formatUtcDayMonth(filter.customStartDate, true)
      : `${formatUtcDayMonth(filter.customStartDate, !sameYear)} – ${formatUtcDayMonth(
          filter.customEndDate,
          true
        )}`;

  const currentShortLabel =
    filter.customStartDate === filter.customEndDate
      ? formatUtcDayMonth(filter.customStartDate, false)
      : `${formatUtcDayMonth(filter.customStartDate, false)} – ${formatUtcDayMonth(
          filter.customEndDate,
          false
        )}`;

  // Previous equivalent period: exact same inclusive day count ending 1 day before startDate
  const prevEndMs = startMs - MS_PER_DAY;
  const prevStartMs = prevEndMs - (days - 1) * MS_PER_DAY;
  const prevStartIso = utcMsToIso(prevStartMs);
  const prevEndIso = utcMsToIso(prevEndMs);
  const prevSameYear = prevStartIso.slice(0, 4) === prevEndIso.slice(0, 4);

  const prevLabel =
    prevStartIso === prevEndIso
      ? formatUtcDayMonth(prevStartIso, true)
      : `${formatUtcDayMonth(prevStartIso, !prevSameYear)} – ${formatUtcDayMonth(
          prevEndIso,
          true
        )}`;

  const prevShortLabel =
    prevStartIso === prevEndIso
      ? formatUtcDayMonth(prevStartIso, false)
      : `${formatUtcDayMonth(prevStartIso, false)} – ${formatUtcDayMonth(
          prevEndIso,
          false
        )}`;

  return {
    valid: true,
    error: null,
    current: {
      startDate: filter.customStartDate,
      endDate: filter.customEndDate,
      days,
      label: currentLabel,
      shortLabel: currentShortLabel,
      isCalendarMonth: false,
    },
    previous: {
      startDate: prevStartIso,
      endDate: prevEndIso,
      days,
      label: prevLabel,
      shortLabel: prevShortLabel,
      isCalendarMonth: false,
    },
  };
}

// ------------------------------------------------------------------
// Defensive Sanitization & Deduplication
// ------------------------------------------------------------------

export interface SanitizedGroupExpenseSet {
  expenses: SharedGroupExpense[];
  duplicateIdsIgnored: number;
  nonGroupRecordsExcluded: number;
}

/**
 * Ensures analytics operate strictly on unique, valid, group-shared expenses
 * belonging to the target group. Private expenses, expenses from other groups,
 * malformed records, and duplicate document IDs are deterministically excluded.
 */
export function sanitizeAndDeduplicateGroupExpenses(
  rawExpenses: ReadonlyArray<SharedGroupExpense>,
  expectedGroupId: string
): SanitizedGroupExpenseSet {
  const uniqueById = new Map<string, SharedGroupExpense>();
  let duplicateIdsIgnored = 0;
  let nonGroupRecordsExcluded = 0;

  for (const record of rawExpenses) {
    const candidate = record as Partial<SharedGroupExpense> & {
      visibility?: string;
    };

    const isStrictlyThisGroupShared =
      candidate.visibility === 'group_shared' &&
      candidate.currencyCode === 'INR' &&
      typeof candidate.groupId === 'string' &&
      candidate.groupId === expectedGroupId &&
      typeof candidate.id === 'string' &&
      candidate.id.trim() !== '' &&
      typeof candidate.amountMinor === 'number' &&
      Number.isInteger(candidate.amountMinor) &&
      candidate.amountMinor > 0 &&
      typeof candidate.expenseDate === 'string' &&
      isValidIsoDate(candidate.expenseDate);

    if (!isStrictlyThisGroupShared) {
      nonGroupRecordsExcluded += 1;
      continue;
    }

    if (uniqueById.has(record.id)) {
      duplicateIdsIgnored += 1;
      continue;
    }

    uniqueById.set(record.id, record);
  }

  return {
    expenses: Array.from(uniqueById.values()),
    duplicateIdsIgnored,
    nonGroupRecordsExcluded,
  };
}

function isWithinWindow(isoDate: string, window: DateRangeWindow): boolean {
  return isoDate >= window.startDate && isoDate <= window.endDate;
}

function computePercentChange(
  currentMinor: number,
  previousMinor: number
): number | null {
  if (previousMinor <= 0) return null;
  return Math.round(((currentMinor - previousMinor) / previousMinor) * 100);
}

function computeSharePercent(partMinor: number, totalMinor: number): number {
  if (totalMinor <= 0 || partMinor <= 0) return 0;
  return Math.round((partMinor / totalMinor) * 100);
}

// ------------------------------------------------------------------
// Deterministic Group Analytics Engine
// ------------------------------------------------------------------

export interface ComputeGroupAnalyticsParams {
  group: Pick<ExpenseGroup, 'id' | 'name' | 'monthlyPoolTargetMinor'>;
  members: readonly GroupMemberRecord[];
  expenses: readonly SharedGroupExpense[];
  filter: GroupAnalyticsFilterState;
  warningThresholdPercent?: number;
  numberingStyle?: NumberingStyle;
  referenceDate?: Date;
}

export function computeGroupAnalytics({
  group,
  members,
  expenses,
  filter,
  warningThresholdPercent = 80,
  numberingStyle = 'indian',
  referenceDate = new Date(),
}: ComputeGroupAnalyticsParams): GroupAnalyticsResult {
  const resolved = resolveGroupDateWindows(filter, referenceDate);
  const { current: currentWindow, previous: previousWindow } = resolved;

  const {
    expenses: cleanExpenses,
    duplicateIdsIgnored,
    nonGroupRecordsExcluded,
  } = sanitizeAndDeduplicateGroupExpenses(expenses, group.id);

  // Filter strictly by category & member (date-agnostic base for multi-month trends)
  const dimensionFiltered = cleanExpenses.filter((expense) => {
    if (filter.category !== 'all' && expense.category !== filter.category) {
      return false;
    }
    if (filter.memberId !== 'all' && expense.ownerId !== filter.memberId) {
      return false;
    }
    return true;
  });

  // Unfiltered group total for the active date window (used for Group Budget Status)
  const groupPeriodExpenses = resolved.valid
    ? cleanExpenses.filter((e) => isWithinWindow(e.expenseDate, currentWindow))
    : [];
  const groupPeriodTotalMinor = groupPeriodExpenses.reduce(
    (sum, e) => sum + e.amountMinor,
    0
  );

  // Active-period and previous-equivalent-period filtered records
  const currentExpenses = resolved.valid
    ? dimensionFiltered.filter((e) =>
        isWithinWindow(e.expenseDate, currentWindow)
      )
    : [];
  const previousExpenses = resolved.valid
    ? dimensionFiltered.filter((e) =>
        isWithinWindow(e.expenseDate, previousWindow)
      )
    : [];

  // Sort recent shared transactions (newest date first, then newest createdAt)
  const filteredExpenses = [...currentExpenses].sort((a, b) => {
    const dateCmp = b.expenseDate.localeCompare(a.expenseDate);
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });

  const totalSharedMinor = currentExpenses.reduce(
    (sum, e) => sum + e.amountMinor,
    0
  );
  const previousPeriodTotalMinor = previousExpenses.reduce(
    (sum, e) => sum + e.amountMinor,
    0
  );
  const periodChangeMinor = totalSharedMinor - previousPeriodTotalMinor;
  const periodChangePercent = computePercentChange(
    totalSharedMinor,
    previousPeriodTotalMinor
  );
  const transactionCount = currentExpenses.length;
  const averageExpenseMinor =
    transactionCount > 0 ? Math.round(totalSharedMinor / transactionCount) : 0;

  // ------------------------------------------------------------------
  // Category-Wise Breakdown (with previous-period comparison)
  // ------------------------------------------------------------------
  const currentCategoryMap = new Map<
    ExpenseCategory,
    { amountMinor: number; count: number }
  >();
  const previousCategoryMap = new Map<ExpenseCategory, number>();

  for (const e of currentExpenses) {
    const agg = currentCategoryMap.get(e.category) ?? {
      amountMinor: 0,
      count: 0,
    };
    agg.amountMinor += e.amountMinor;
    agg.count += 1;
    currentCategoryMap.set(e.category, agg);
  }

  for (const e of previousExpenses) {
    previousCategoryMap.set(
      e.category,
      (previousCategoryMap.get(e.category) ?? 0) + e.amountMinor
    );
  }

  const categoryBreakdown: GroupCategorySummary[] = Array.from(
    currentCategoryMap.entries()
  )
    .map(([category, agg]) => {
      const previousAmountMinor = previousCategoryMap.get(category) ?? 0;
      return {
        category,
        amountMinor: agg.amountMinor,
        previousAmountMinor,
        changeMinor: agg.amountMinor - previousAmountMinor,
        changePercent: computePercentChange(agg.amountMinor, previousAmountMinor),
        count: agg.count,
        sharePercent: computeSharePercent(agg.amountMinor, totalSharedMinor),
      };
    })
    .sort(
      (a, b) =>
        b.amountMinor - a.amountMinor || a.category.localeCompare(b.category)
    );

  const highestSpendingCategory =
    categoryBreakdown.length > 0 && categoryBreakdown[0].amountMinor > 0
      ? categoryBreakdown[0]
      : null;

  // ------------------------------------------------------------------
  // Member Leaderboard (with per-member category breakdown & period delta)
  // ------------------------------------------------------------------
  const memberDirectory = new Map<
    string,
    { displayName: string; role: GroupRole | 'former'; isCurrentMember: boolean }
  >();

  for (const m of members) {
    if (filter.memberId !== 'all' && m.userId !== filter.memberId) {
      continue;
    }
    memberDirectory.set(m.userId, {
      displayName: m.displayName,
      role: m.role,
      isCurrentMember: true,
    });
  }

  // Include historical payers who left the group if they have expenses in current/previous windows
  for (const e of [...currentExpenses, ...previousExpenses]) {
    if (!memberDirectory.has(e.ownerId)) {
      memberDirectory.set(e.ownerId, {
        displayName: e.ownerName || 'Former Member',
        role: 'former',
        isCurrentMember: false,
      });
    }
  }

  const memberCurrentMap = new Map<
    string,
    {
      totalMinor: number;
      count: number;
      categories: Map<ExpenseCategory, { amountMinor: number; count: number }>;
    }
  >();
  const memberPreviousMap = new Map<string, number>();

  for (const e of currentExpenses) {
    let agg = memberCurrentMap.get(e.ownerId);
    if (!agg) {
      agg = { totalMinor: 0, count: 0, categories: new Map() };
      memberCurrentMap.set(e.ownerId, agg);
    }
    agg.totalMinor += e.amountMinor;
    agg.count += 1;

    const catAgg = agg.categories.get(e.category) ?? {
      amountMinor: 0,
      count: 0,
    };
    catAgg.amountMinor += e.amountMinor;
    catAgg.count += 1;
    agg.categories.set(e.category, catAgg);
  }

  for (const e of previousExpenses) {
    memberPreviousMap.set(
      e.ownerId,
      (memberPreviousMap.get(e.ownerId) ?? 0) + e.amountMinor
    );
  }

  const unsortedEntries: Omit<GroupLeaderboardEntry, 'rank'>[] = Array.from(
    memberDirectory.entries()
  ).map(([userId, meta]) => {
    const cur = memberCurrentMap.get(userId);
    const totalMinor = cur?.totalMinor ?? 0;
    const expenseCount = cur?.count ?? 0;
    const previousTotalMinor = memberPreviousMap.get(userId) ?? 0;
    const changeMinor = totalMinor - previousTotalMinor;
    const changePercent = computePercentChange(totalMinor, previousTotalMinor);

    const memberCategories: MemberCategoryShare[] = cur
      ? Array.from(cur.categories.entries())
          .map(([category, catAgg]) => ({
            category,
            amountMinor: catAgg.amountMinor,
            count: catAgg.count,
            shareOfMemberPercent: computeSharePercent(
              catAgg.amountMinor,
              totalMinor
            ),
          }))
          .sort(
            (a, b) =>
              b.amountMinor - a.amountMinor ||
              a.category.localeCompare(b.category)
          )
      : [];

    return {
      userId,
      displayName: meta.displayName,
      role: meta.role,
      isCurrentMember: meta.isCurrentMember,
      totalMinor,
      previousTotalMinor,
      changeMinor,
      changePercent,
      sharePercent: computeSharePercent(totalMinor, totalSharedMinor),
      expenseCount,
      categoryBreakdown: memberCategories,
    };
  });

  unsortedEntries.sort(
    (a, b) =>
      b.totalMinor - a.totalMinor ||
      b.expenseCount - a.expenseCount ||
      a.displayName.localeCompare(b.displayName)
  );

  // Standard competition ranking (1, 1, 3 on equal non-zero totals)
  const leaderboard: GroupLeaderboardEntry[] = unsortedEntries.map(
    (entry, index, arr) => {
      if (index > 0 && entry.totalMinor === arr[index - 1].totalMinor) {
        const firstSameIdx = arr.findIndex(
          (item) => item.totalMinor === entry.totalMinor
        );
        return { ...entry, rank: firstSameIdx + 1 };
      }
      return { ...entry, rank: index + 1 };
    }
  );

  const highestSpendingMember =
    leaderboard.length > 0 && leaderboard[0].totalMinor > 0
      ? leaderboard[0]
      : null;

  // ------------------------------------------------------------------
  // Monthly (6m) & Daily (14d) Trends Anchored to Active Window End
  // ------------------------------------------------------------------
  const monthlyBucketMap = new Map<
    string,
    { amountMinor: number; count: number }
  >();
  const dailyBucketMap = new Map<
    string,
    { amountMinor: number; count: number }
  >();

  for (const e of dimensionFiltered) {
    const monthKey = e.expenseDate.slice(0, 7);
    const monAgg = monthlyBucketMap.get(monthKey) ?? {
      amountMinor: 0,
      count: 0,
    };
    monAgg.amountMinor += e.amountMinor;
    monAgg.count += 1;
    monthlyBucketMap.set(monthKey, monAgg);

    const dayAgg = dailyBucketMap.get(e.expenseDate) ?? {
      amountMinor: 0,
      count: 0,
    };
    dayAgg.amountMinor += e.amountMinor;
    dayAgg.count += 1;
    dailyBucketMap.set(e.expenseDate, dayAgg);
  }

  const endMs = parseIsoToUtcMs(currentWindow.endDate);
  const endUtcDate = new Date(endMs);
  const anchorYear = endUtcDate.getUTCFullYear();
  const anchorMonth = endUtcDate.getUTCMonth();

  const monthlyTrends: MonthlyExpenseTrendPoint[] = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(anchorYear, anchorMonth - offset, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    const agg = monthlyBucketMap.get(key);
    monthlyTrends.push({
      monthKey: key,
      label: dt.toLocaleDateString('en-IN', {
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
      }),
      amountMinor: agg?.amountMinor ?? 0,
      count: agg?.count ?? 0,
    });
  }

  // Anchor daily 14-day series to min(currentWindow.endDate, referenceDate) when in current month
  const todayUtcMs = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const dailyAnchorMs =
    filter.periodPreset === 'current_month'
      ? Math.min(endMs, todayUtcMs)
      : endMs;

  const dailyTrends: DailyTrendPoint[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dayMs = dailyAnchorMs - offset * MS_PER_DAY;
    const iso = utcMsToIso(dayMs);
    const agg = dailyBucketMap.get(iso);
    dailyTrends.push({
      date: iso,
      label: formatUtcDayMonth(iso, false),
      amountMinor: agg?.amountMinor ?? 0,
      count: agg?.count ?? 0,
    });
  }

  // ------------------------------------------------------------------
  // Group Budget Status (evaluated against full period group spending)
  // ------------------------------------------------------------------
  let budgetStatus: GroupBudgetStatus | null = null;
  if (group.monthlyPoolTargetMinor > 0 && resolved.valid) {
    const isProrated = !currentWindow.isCalendarMonth;
    const effectiveTargetMinor = isProrated
      ? Math.max(
          1,
          Math.round((group.monthlyPoolTargetMinor * currentWindow.days) / 30)
        )
      : group.monthlyPoolTargetMinor;

    const spentMinor = groupPeriodTotalMinor;
    const remainingMinor = effectiveTargetMinor - spentMinor;
    const overageMinor = Math.max(0, spentMinor - effectiveTargetMinor);
    const utilizationPercent = Math.round(
      (spentMinor / effectiveTargetMinor) * 100
    );

    const status: GroupBudgetStatus['status'] =
      spentMinor > effectiveTargetMinor
        ? 'exceeded'
        : utilizationPercent >= warningThresholdPercent
        ? 'approaching'
        : 'on_track';

    budgetStatus = {
      monthlyTargetMinor: group.monthlyPoolTargetMinor,
      effectiveTargetMinor,
      spentMinor,
      remainingMinor,
      overageMinor,
      utilizationPercent,
      warningThresholdPercent,
      status,
      isProrated,
      periodDays: currentWindow.days,
      isFilteredSubset:
        filter.category !== 'all' || filter.memberId !== 'all',
    };
  }

  // ------------------------------------------------------------------
  // Deterministic, Data-Backed Insights
  // ------------------------------------------------------------------
  const insights = generateGroupInsights({
    currentWindow,
    previousWindow,
    totalSharedMinor,
    previousPeriodTotalMinor,
    periodChangeMinor,
    periodChangePercent,
    transactionCount,
    highestSpendingCategory,
    budgetStatus,
    leaderboard,
    numberingStyle,
    isValidWindow: resolved.valid,
  });

  return {
    dateWindowValid: resolved.valid,
    dateWindowError: resolved.error,
    currentWindow,
    previousWindow,
    deduplicatedRecordCount: cleanExpenses.length,
    duplicateIdsIgnored,
    nonGroupRecordsExcluded,
    totalSharedMinor,
    groupPeriodTotalMinor,
    previousPeriodTotalMinor,
    periodChangeMinor,
    periodChangePercent,
    transactionCount,
    averageExpenseMinor,
    highestSpendingMember,
    highestSpendingCategory,
    leaderboard,
    categoryBreakdown,
    monthlyTrends,
    dailyTrends,
    budgetStatus,
    insights,
    filteredExpenses,
  };
}

interface InsightInput {
  currentWindow: DateRangeWindow;
  previousWindow: DateRangeWindow;
  totalSharedMinor: number;
  previousPeriodTotalMinor: number;
  periodChangeMinor: number;
  periodChangePercent: number | null;
  transactionCount: number;
  highestSpendingCategory: GroupCategorySummary | null;
  budgetStatus: GroupBudgetStatus | null;
  leaderboard: GroupLeaderboardEntry[];
  numberingStyle: NumberingStyle;
  isValidWindow: boolean;
}

function generateGroupInsights(input: InsightInput): GroupInsight[] {
  if (!input.isValidWindow) return [];

  const insights: GroupInsight[] = [];
  const fmt = (minor: number) => formatMinorINR(minor, input.numberingStyle);

  // 1. Period-over-period comparison insight
  if (input.totalSharedMinor > 0 && input.previousPeriodTotalMinor > 0) {
    const pct = input.periodChangePercent ?? 0;
    if (pct >= 5) {
      insights.push({
        id: 'period-increase',
        kind: 'period_change',
        severity: 'caution',
        badgeLabel: 'Higher spend',
        title: `Shared spending increased by ${pct}% vs ${input.previousWindow.shortLabel}`,
        detail: `Group expenditure rose by ${fmt(
          input.periodChangeMinor
        )} (from ${fmt(input.previousPeriodTotalMinor)} to ${fmt(
          input.totalSharedMinor
        )}) across ${input.transactionCount} recorded ${
          input.transactionCount === 1 ? 'entry' : 'entries'
        }.`,
        metricLabel: `+${pct}%`,
      });
    } else if (pct <= -5) {
      insights.push({
        id: 'period-decrease',
        kind: 'period_change',
        severity: 'positive',
        badgeLabel: 'Lower spend',
        title: `Shared spending decreased by ${Math.abs(pct)}% vs ${
          input.previousWindow.shortLabel
        }`,
        detail: `Group expenditure dropped by ${fmt(
          Math.abs(input.periodChangeMinor)
        )} (from ${fmt(input.previousPeriodTotalMinor)} to ${fmt(
          input.totalSharedMinor
        )}).`,
        metricLabel: `${pct}%`,
      });
    } else {
      insights.push({
        id: 'period-steady',
        kind: 'period_change',
        severity: 'info',
        badgeLabel: 'Steady pace',
        title: `Shared spending is tracking close to ${input.previousWindow.shortLabel}`,
        detail: `Current total of ${fmt(input.totalSharedMinor)} is within ${Math.abs(
          pct
        )}% of the previous period (${fmt(input.previousPeriodTotalMinor)}).`,
        metricLabel: pct === 0 ? '0%' : `${pct > 0 ? '+' : ''}${pct}%`,
      });
    }
  } else if (input.totalSharedMinor > 0 && input.previousPeriodTotalMinor === 0) {
    insights.push({
      id: 'period-baseline',
      kind: 'period_change',
      severity: 'info',
      badgeLabel: 'New baseline',
      title: `${fmt(input.totalSharedMinor)} recorded in ${
        input.currentWindow.shortLabel
      }`,
      detail: `No shared expenses were recorded during ${input.previousWindow.label}, so period-over-period comparisons will appear once prior data exists.`,
      metricLabel: `${input.transactionCount} ${
        input.transactionCount === 1 ? 'entry' : 'entries'
      }`,
    });
  }

  // 2. Highest expenditure category insight
  if (input.highestSpendingCategory && input.totalSharedMinor > 0) {
    const top = input.highestSpendingCategory;
    insights.push({
      id: 'top-category',
      kind: 'top_category',
      severity: 'info',
      badgeLabel: 'Top category',
      title: `${top.category} is the largest expenditure category`,
      detail: `Represents ${top.sharePercent}% of group spending (${fmt(
        top.amountMinor
      )}) across ${top.count} shared ${top.count === 1 ? 'entry' : 'entries'}${
        top.changePercent !== null
          ? `, ${top.changePercent >= 0 ? '+' : ''}${top.changePercent}% vs ${
              input.previousWindow.shortLabel
            }.`
          : '.'
      }`,
      metricLabel: `${top.sharePercent}% share`,
    });
  }

  // 3. Group budget threshold insight
  if (input.budgetStatus) {
    const b = input.budgetStatus;
    const scopeText = b.isProrated
      ? `prorated ${b.periodDays}-day group budget`
      : 'monthly group budget';

    if (b.status === 'exceeded') {
      insights.push({
        id: 'budget-exceeded',
        kind: 'budget_status',
        severity: 'negative',
        badgeLabel: 'Over target',
        title: `Group budget exceeded by ${fmt(b.overageMinor)}`,
        detail: `Total group shared spend reached ${fmt(b.spentMinor)} (${
          b.utilizationPercent
        }%) against the ${fmt(b.effectiveTargetMinor)} ${scopeText}.`,
        metricLabel: `${b.utilizationPercent}% used`,
      });
    } else if (b.status === 'approaching') {
      insights.push({
        id: 'budget-approaching',
        kind: 'budget_status',
        severity: 'caution',
        badgeLabel: 'Budget caution',
        title: `Group budget is approaching its limit (${b.utilizationPercent}%)`,
        detail: `${fmt(b.remainingMinor)} remains before reaching the ${fmt(
          b.effectiveTargetMinor
        )} ${scopeText} (alert threshold: ${b.warningThresholdPercent}%).`,
        metricLabel: `${b.utilizationPercent}% used`,
      });
    } else if (b.spentMinor > 0) {
      insights.push({
        id: 'budget-on-track',
        kind: 'budget_status',
        severity: 'positive',
        badgeLabel: 'Within target',
        title: `Group spending is within budget (${b.utilizationPercent}% used)`,
        detail: `${fmt(b.remainingMinor)} remains under the ${fmt(
          b.effectiveTargetMinor
        )} ${scopeText}.`,
        metricLabel: `${fmt(b.remainingMinor)} left`,
      });
    }
  }

  // 4. Significant member spending shift insight
  const significantMember = input.leaderboard
    .filter(
      (m) =>
        m.previousTotalMinor > 0 &&
        m.changePercent !== null &&
        Math.abs(m.changePercent) >= 25 &&
        Math.abs(m.changeMinor) >= 50000 // At least ₹500 shift
    )
    .sort((a, b) => Math.abs(b.changeMinor) - Math.abs(a.changeMinor))[0];

  if (significantMember && significantMember.changePercent !== null) {
    const increased = significantMember.changeMinor > 0;
    insights.push({
      id: `member-shift-${significantMember.userId}`,
      kind: 'member_shift',
      severity: increased ? 'caution' : 'positive',
      badgeLabel: 'Member shift',
      title: `${significantMember.displayName}'s shared spending ${
        increased ? 'increased' : 'decreased'
      } by ${Math.abs(significantMember.changePercent)}%`,
      detail: `Moved from ${fmt(
        significantMember.previousTotalMinor
      )} in ${input.previousWindow.shortLabel} to ${fmt(
        significantMember.totalMinor
      )} in ${input.currentWindow.shortLabel} (${
        increased ? '+' : '-'
      }${fmt(Math.abs(significantMember.changeMinor))}).`,
      metricLabel: `${increased ? '+' : ''}${significantMember.changePercent}%`,
    });
  }

  return insights;
}
