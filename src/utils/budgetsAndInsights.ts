import { ALL_CATEGORIES } from '../data/illustrativeData';
import type {
  AiExplanationPayload,
  BudgetFormDraft,
  BudgetScopeType,
  BudgetStatus,
  EvaluatedBudget,
  EvaluatedGoal,
  ExpenseCategory,
  GoalComputedStatus,
  GoalFormDraft,
  NumberingStyle,
  PersistentBudget,
  PersistentGoal,
  PersonalExpense,
  SharedGroupExpense,
  SmartInsight,
} from '../types/finance';
import {
  formatMinorINR,
  MAX_EXPENSE_AMOUNT_MINOR,
  parseMajorToMinor,
} from './money';

export const MAX_GOAL_AMOUNT_MINOR = 10_000_000_000; // ₹10,00,00,000.00 in paise
export const MIN_FORECAST_ELAPSED_DAYS = 3;
export const ANOMALY_MIN_PERCENT_DELTA = 25;
export const ANOMALY_MIN_MINOR_DELTA = 50_000; // ₹500.00 in paise

export type ScopedExpenseRecord = PersonalExpense | SharedGroupExpense;

export interface MonthContext {
  year: number;
  monthIndex: number; // 0-based
  monthPrefix: string; // YYYY-MM
  monthLabel: string; // e.g., Dec 2026
  startDate: string; // YYYY-MM-01
  endDate: string; // YYYY-MM-DD
  elapsedDays: number;
  daysInMonth: number;
}

export interface ValidationOutcome<T> {
  ok: boolean;
  errors: Record<string, string>;
  value?: T;
}

export interface ValidatedBudgetInput {
  budgetKind: 'overall' | 'category';
  category: '' | ExpenseCategory;
  limitMinor: number;
  warningThresholdPercent: number;
  notes?: string;
}

export interface ValidatedGoalInput {
  name: string;
  targetMinor: number;
  currentMinor: number;
  monthlyContributionMinor: number;
  targetDate: string;
  status: 'active' | 'paused' | 'completed';
  notes?: string;
}

export interface SmartInsightsBundle {
  monthContext: MonthContext;
  currentMonthTotalMinor: number;
  previousMonthTotalMinor: number;
  monthOverMonthChangePercent: number | null;
  topCategories: Array<{
    category: ExpenseCategory;
    spentMinor: number;
    sharePercent: number;
  }>;
  insights: SmartInsight[];
}

/**
 * Exact half-up integer division for non-negative integers.
 */
export function roundHalfUpDiv(numerator: number, denominator: number): number {
  if (denominator <= 0 || numerator <= 0) return 0;
  return Math.floor((numerator * 2 + denominator) / (2 * denominator));
}

/**
 * Exact integer-paise parser supporting ₹0 and goal-scale caps without float drift.
 */
export function parseInrToMinorWithBounds(
  rawInput: string,
  options: {
    allowZero?: boolean;
    maxMinor: number;
    fieldLabel: string;
  }
): { ok: true; amountMinor: number } | { ok: false; error: string } {
  const cleaned = rawInput.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) {
    return {
      ok: false,
      error: `Please enter ${options.fieldLabel} in INR.`,
    };
  }
  if (cleaned.startsWith('-')) {
    return {
      ok: false,
      error: `${options.fieldLabel} cannot be negative.`,
    };
  }
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) {
    return {
      ok: false,
      error: `Enter a valid ${options.fieldLabel} with up to 2 decimal places.`,
    };
  }

  const [wholePartStr, fractionPartStr = ''] = cleaned.split('.');
  const wholeRupees = Number.parseInt(wholePartStr, 10);
  const paise = Number.parseInt(fractionPartStr.padEnd(2, '0'), 10);

  if (!Number.isSafeInteger(wholeRupees) || !Number.isSafeInteger(paise)) {
    return { ok: false, error: `${options.fieldLabel} is too large.` };
  }

  const amountMinor = wholeRupees * 100 + paise;
  if (!Number.isSafeInteger(amountMinor)) {
    return { ok: false, error: `${options.fieldLabel} is too large.` };
  }

  if (!options.allowZero && amountMinor <= 0) {
    return {
      ok: false,
      error: `${options.fieldLabel} must be greater than ₹0.`,
    };
  }

  if (amountMinor > options.maxMinor) {
    return {
      ok: false,
      error: `${options.fieldLabel} exceeds the supported maximum.`,
    };
  }

  return { ok: true, amountMinor };
}

export function isValidIsoDateString(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map((part) => Number.parseInt(part, 10));
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

export function formatIsoDateUtc(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getActiveMonthContext(referenceDate: Date = new Date()): MonthContext {
  const year = referenceDate.getFullYear();
  const monthIndex = referenceDate.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const elapsedDays = Math.min(daysInMonth, Math.max(1, referenceDate.getDate()));
  const monthStr = String(monthIndex + 1).padStart(2, '0');
  const monthPrefix = `${year}-${monthStr}`;
  const monthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, monthIndex, 1));

  return {
    year,
    monthIndex,
    monthPrefix,
    monthLabel,
    startDate: `${monthPrefix}-01`,
    endDate: `${monthPrefix}-${String(daysInMonth).padStart(2, '0')}`,
    elapsedDays,
    daysInMonth,
  };
}

export function getMonthPrefixOffset(
  year: number,
  monthIndex: number,
  monthOffset: number
): string {
  const target = new Date(year, monthIndex + monthOffset, 1);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
}

export function validateBudgetDraft(
  draft: BudgetFormDraft,
  existingBudgets: PersistentBudget[],
  editingBudgetId?: string
): ValidationOutcome<ValidatedBudgetInput> {
  const errors: Record<string, string> = {};

  const budgetKind = draft.budgetKind;
  if (budgetKind !== 'overall' && budgetKind !== 'category') {
    errors.budgetKind = 'Choose either an overall monthly budget or a category budget.';
  }

  let category: '' | ExpenseCategory = '';
  if (budgetKind === 'category') {
    if (!(ALL_CATEGORIES as readonly string[]).includes(draft.category)) {
      errors.category = 'Select a valid spending category.';
    } else {
      category = draft.category as ExpenseCategory;
    }
  }

  // Prevent duplicate overall or duplicate category budgets within the same scope
  const duplicate = existingBudgets.find((item) => {
    if (editingBudgetId && item.id === editingBudgetId) return false;
    if (budgetKind === 'overall') return item.budgetKind === 'overall';
    return item.budgetKind === 'category' && item.category === category;
  });
  if (duplicate) {
    errors.category =
      budgetKind === 'overall'
        ? 'An overall monthly budget already exists for this scope. Edit it instead.'
        : `A monthly budget for ${category} already exists in this scope.`;
  }

  const parsedLimit = parseMajorToMinor(draft.limitMajorInput);
  if (!parsedLimit.ok) {
    errors.limitMajorInput = parsedLimit.error;
  } else if (parsedLimit.amountMinor > MAX_EXPENSE_AMOUNT_MINOR) {
    errors.limitMajorInput = 'Monthly budget cannot exceed ₹1,00,00,000.';
  }

  const threshold = Math.trunc(Number(draft.warningThresholdPercent));
  if (!Number.isInteger(threshold) || threshold < 50 || threshold > 100) {
    errors.warningThresholdPercent = 'Alert threshold must be between 50% and 100%.';
  }

  const trimmedNotes = draft.notes.trim();
  if (trimmedNotes.length > 160) {
    errors.notes = 'Notes must be 160 characters or fewer.';
  }

  if (Object.keys(errors).length > 0 || !parsedLimit.ok) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: {},
    value: {
      budgetKind,
      category,
      limitMinor: parsedLimit.amountMinor,
      warningThresholdPercent: threshold,
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    },
  };
}

export function validateGoalDraft(
  draft: GoalFormDraft
): ValidationOutcome<ValidatedGoalInput> {
  const errors: Record<string, string> = {};

  const name = draft.name.trim();
  if (name.length < 1 || name.length > 80) {
    errors.name = 'Goal name must be between 1 and 80 characters.';
  }

  const parsedTarget = parseInrToMinorWithBounds(draft.targetMajorInput, {
    allowZero: false,
    maxMinor: MAX_GOAL_AMOUNT_MINOR,
    fieldLabel: 'Target amount',
  });
  if (!parsedTarget.ok) {
    errors.targetMajorInput = parsedTarget.error;
  }

  const parsedCurrent = parseInrToMinorWithBounds(draft.currentMajorInput || '0', {
    allowZero: true,
    maxMinor: MAX_GOAL_AMOUNT_MINOR,
    fieldLabel: 'Current savings',
  });
  if (!parsedCurrent.ok) {
    errors.currentMajorInput = parsedCurrent.error;
  }

  const parsedMonthly = parseInrToMinorWithBounds(
    draft.monthlyContributionMajorInput || '0',
    {
      allowZero: true,
      maxMinor: MAX_EXPENSE_AMOUNT_MINOR,
      fieldLabel: 'Planned monthly contribution',
    }
  );
  if (!parsedMonthly.ok) {
    errors.monthlyContributionMajorInput = parsedMonthly.error;
  }

  if (!isValidIsoDateString(draft.targetDate)) {
    errors.targetDate = 'Select a valid target date (YYYY-MM-DD).';
  }

  if (
    draft.status !== 'active' &&
    draft.status !== 'paused' &&
    draft.status !== 'completed'
  ) {
    errors.status = 'Select a valid goal status.';
  }

  const trimmedNotes = draft.notes.trim();
  if (trimmedNotes.length > 200) {
    errors.notes = 'Notes must be 200 characters or fewer.';
  }

  if (
    Object.keys(errors).length > 0 ||
    !parsedTarget.ok ||
    !parsedCurrent.ok ||
    !parsedMonthly.ok
  ) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: {},
    value: {
      name,
      targetMinor: parsedTarget.amountMinor,
      currentMinor: parsedCurrent.amountMinor,
      monthlyContributionMinor: parsedMonthly.amountMinor,
      targetDate: draft.targetDate,
      status: draft.status,
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    },
  };
}

/**
 * Deduplicates expense records and guarantees strict scope isolation
 * (no private expenses inside group budgets, no cross-group leakage).
 */
export function filterAndDeduplicateScopeExpenses(
  expenses: ScopedExpenseRecord[],
  scopeType: BudgetScopeType,
  groupId?: string
): ScopedExpenseRecord[] {
  const seenIds = new Set<string>();
  const result: ScopedExpenseRecord[] = [];

  for (const expense of expenses) {
    if (!expense || !expense.id || seenIds.has(expense.id)) continue;
    if (expense.currencyCode !== 'INR') continue;
    if (!Number.isInteger(expense.amountMinor) || expense.amountMinor <= 0) continue;
    if (!isValidIsoDateString(expense.expenseDate)) continue;

    if (scopeType === 'group') {
      if (expense.visibility !== 'group_shared') continue;
      if (!groupId || !('groupId' in expense) || expense.groupId !== groupId) continue;
    } else {
      if (expense.visibility === 'group_shared') continue;
    }

    seenIds.add(expense.id);
    result.push(expense);
  }

  return result;
}

/**
 * Deterministically evaluates monthly budgets against actual persisted expenses
 * and attaches transparent statistical pace projections.
 */
export function evaluateBudgets(params: {
  budgets: PersistentBudget[];
  expenses: ScopedExpenseRecord[];
  scopeType: BudgetScopeType;
  groupId?: string;
  referenceDate?: Date;
}): EvaluatedBudget[] {
  const monthContext = getActiveMonthContext(params.referenceDate);
  const scopedExpenses = filterAndDeduplicateScopeExpenses(
    params.expenses,
    params.scopeType,
    params.groupId
  );

  const monthExpenses = scopedExpenses.filter((exp) =>
    exp.expenseDate.startsWith(monthContext.monthPrefix)
  );

  const totalMonthMinor = monthExpenses.reduce(
    (sum, item) => sum + item.amountMinor,
    0
  );

  const spentByCategory = new Map<ExpenseCategory, number>();
  for (const exp of monthExpenses) {
    spentByCategory.set(
      exp.category,
      (spentByCategory.get(exp.category) ?? 0) + exp.amountMinor
    );
  }

  return params.budgets
    .map((budget): EvaluatedBudget => {
      const actualSpentMinor =
        budget.budgetKind === 'overall'
          ? totalMonthMinor
          : spentByCategory.get(budget.category as ExpenseCategory) ?? 0;

      const remainingMinor = Math.max(0, budget.limitMinor - actualSpentMinor);
      const overageMinor = Math.max(0, actualSpentMinor - budget.limitMinor);
      const percentConsumed =
        budget.limitMinor > 0
          ? roundHalfUpDiv(actualSpentMinor * 100, budget.limitMinor)
          : 0;

      let status: BudgetStatus = 'on_track';
      if (actualSpentMinor > budget.limitMinor) {
        status = 'exceeded';
      } else if (percentConsumed >= budget.warningThresholdPercent) {
        status = 'approaching';
      }

      const elapsedDays = monthContext.elapsedDays;
      const daysInMonth = monthContext.daysInMonth;
      const dailyRunRateMinor = roundHalfUpDiv(actualSpentMinor, elapsedDays);
      const projectedMonthEndMinor = roundHalfUpDiv(
        actualSpentMinor * daysInMonth,
        elapsedDays
      );
      const forecastReady =
        elapsedDays >= MIN_FORECAST_ELAPSED_DAYS &&
        actualSpentMinor > 0 &&
        elapsedDays < daysInMonth;
      const likelyToExceedAtCurrentRate =
        forecastReady &&
        actualSpentMinor <= budget.limitMinor &&
        projectedMonthEndMinor > budget.limitMinor;

      return {
        budget,
        actualSpentMinor,
        remainingMinor,
        overageMinor,
        percentConsumed,
        status,
        elapsedDays,
        daysInMonth,
        dailyRunRateMinor,
        projectedMonthEndMinor,
        likelyToExceedAtCurrentRate,
        forecastReady,
      };
    })
    .sort((a, b) => {
      if (a.budget.budgetKind !== b.budget.budgetKind) {
        return a.budget.budgetKind === 'overall' ? -1 : 1;
      }
      return b.percentConsumed - a.percentConsumed;
    });
}

function daysBetweenIsoDates(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map((n) => Number.parseInt(n, 10));
  const [ty, tm, td] = toIso.split('-').map((n) => Number.parseInt(n, 10));
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/**
 * Deterministically evaluates personal or group savings goals, including
 * required monthly pace to hit the target date.
 */
export function evaluateGoals(params: {
  goals: PersistentGoal[];
  referenceDate?: Date;
}): EvaluatedGoal[] {
  const todayIso = formatIsoDateUtc(params.referenceDate ?? new Date());

  return params.goals
    .map((goal): EvaluatedGoal => {
      const remainingMinor = Math.max(0, goal.targetMinor - goal.currentMinor);
      const percentComplete =
        goal.targetMinor > 0
          ? Math.min(100, roundHalfUpDiv(goal.currentMinor * 100, goal.targetMinor))
          : 0;

      const daysRemaining = isValidIsoDateString(goal.targetDate)
        ? daysBetweenIsoDates(todayIso, goal.targetDate)
        : 0;

      const monthsRemaining =
        daysRemaining <= 0 ? 0 : Math.max(1, Math.ceil(daysRemaining / 30));

      const requiredMonthlyMinor =
        remainingMinor === 0
          ? 0
          : monthsRemaining <= 0
            ? remainingMinor
            : Math.ceil(remainingMinor / monthsRemaining);

      let computedStatus: GoalComputedStatus = 'on_track';
      if (goal.status === 'completed' || remainingMinor === 0) {
        computedStatus = 'completed';
      } else if (goal.status === 'paused') {
        computedStatus = 'paused';
      } else if (daysRemaining < 0) {
        computedStatus = 'overdue';
      } else if (goal.monthlyContributionMinor >= requiredMonthlyMinor) {
        computedStatus = 'on_track';
      } else {
        computedStatus = 'behind_pace';
      }

      return {
        goal,
        remainingMinor,
        percentComplete,
        daysRemaining,
        monthsRemaining,
        requiredMonthlyMinor,
        computedStatus,
      };
    })
    .sort((a, b) => {
      const order: Record<GoalComputedStatus, number> = {
        overdue: 0,
        behind_pace: 1,
        on_track: 2,
        paused: 3,
        completed: 4,
      };
      if (order[a.computedStatus] !== order[b.computedStatus]) {
        return order[a.computedStatus] - order[b.computedStatus];
      }
      return a.goal.targetDate.localeCompare(b.goal.targetDate);
    });
}

/**
 * Generates deterministic spending metrics and transparent statistical pace/anomaly insights.
 * Never fabricates figures or presents projections as guaranteed outcomes.
 */
export function generateSmartInsights(params: {
  scopeLabel: string;
  scopeType: BudgetScopeType;
  groupId?: string;
  expenses: ScopedExpenseRecord[];
  evaluatedBudgets: EvaluatedBudget[];
  evaluatedGoals: EvaluatedGoal[];
  numberingStyle?: NumberingStyle;
  referenceDate?: Date;
}): SmartInsightsBundle {
  const numberingStyle = params.numberingStyle ?? 'indian';
  const monthContext = getActiveMonthContext(params.referenceDate);
  const scopedExpenses = filterAndDeduplicateScopeExpenses(
    params.expenses,
    params.scopeType,
    params.groupId
  );

  const prevMonthPrefix = getMonthPrefixOffset(
    monthContext.year,
    monthContext.monthIndex,
    -1
  );
  const trailing3Prefixes = [
    getMonthPrefixOffset(monthContext.year, monthContext.monthIndex, -1),
    getMonthPrefixOffset(monthContext.year, monthContext.monthIndex, -2),
    getMonthPrefixOffset(monthContext.year, monthContext.monthIndex, -3),
  ];

  let currentMonthTotalMinor = 0;
  let previousMonthTotalMinor = 0;

  const currentByCategory = new Map<ExpenseCategory, number>();
  const trailingByCategoryMonth = new Map<ExpenseCategory, Map<string, number>>();

  for (const exp of scopedExpenses) {
    const prefix = exp.expenseDate.slice(0, 7);
    if (prefix === monthContext.monthPrefix) {
      currentMonthTotalMinor += exp.amountMinor;
      currentByCategory.set(
        exp.category,
        (currentByCategory.get(exp.category) ?? 0) + exp.amountMinor
      );
    }
    if (prefix === prevMonthPrefix) {
      previousMonthTotalMinor += exp.amountMinor;
    }
    if (trailing3Prefixes.includes(prefix)) {
      const catMonths =
        trailingByCategoryMonth.get(exp.category) ?? new Map<string, number>();
      catMonths.set(prefix, (catMonths.get(prefix) ?? 0) + exp.amountMinor);
      trailingByCategoryMonth.set(exp.category, catMonths);
    }
  }

  const topCategories = Array.from(currentByCategory.entries())
    .map(([category, spentMinor]) => ({
      category,
      spentMinor,
      sharePercent:
        currentMonthTotalMinor > 0
          ? roundHalfUpDiv(spentMinor * 100, currentMonthTotalMinor)
          : 0,
    }))
    .sort((a, b) => b.spentMinor - a.spentMinor)
    .slice(0, 5);

  let monthOverMonthChangePercent: number | null = null;
  if (previousMonthTotalMinor > 0) {
    const diff = currentMonthTotalMinor - previousMonthTotalMinor;
    const absPct = roundHalfUpDiv(Math.abs(diff) * 100, previousMonthTotalMinor);
    monthOverMonthChangePercent = diff < 0 ? -absPct : absPct;
  }

  const insights: SmartInsight[] = [];

  // 1. Deterministic: Exceeded budgets
  for (const item of params.evaluatedBudgets) {
    if (item.status === 'exceeded') {
      const label =
        item.budget.budgetKind === 'overall'
          ? `${params.scopeLabel} overall monthly budget`
          : item.budget.category;
      insights.push({
        id: `budget-exceeded-${item.budget.id}`,
        method: 'deterministic_metric',
        severity: 'alert',
        title: `${label} has exceeded its monthly budget`,
        detail: `Actual recorded spend is ${formatMinorINR(item.actualSpentMinor, numberingStyle)} against a ${formatMinorINR(item.budget.limitMinor, numberingStyle)} limit — ${formatMinorINR(item.overageMinor, numberingStyle)} over budget.`,
        metricLabel: `${item.percentConsumed}% used`,
        ...(item.budget.category ? { category: item.budget.category } : {}),
      });
    }
  }

  // 2. Statistical Forecast: Budgets likely to exceed at current spending rate
  for (const item of params.evaluatedBudgets) {
    if (item.likelyToExceedAtCurrentRate) {
      const label =
        item.budget.budgetKind === 'overall'
          ? `${params.scopeLabel} overall monthly budget`
          : item.budget.category;
      const projectedOverage = item.projectedMonthEndMinor - item.budget.limitMinor;
      insights.push({
        id: `budget-pace-${item.budget.id}`,
        method: 'statistical_forecast',
        severity: 'warning',
        title: `${label} is likely to exceed its limit at the current pace`,
        detail: `Based on ${formatMinorINR(item.dailyRunRateMinor, numberingStyle)}/day across ${item.elapsedDays} elapsed days of ${monthContext.monthLabel}, linear run-rate spending projects ~${formatMinorINR(item.projectedMonthEndMinor, numberingStyle)} by month-end (+${formatMinorINR(projectedOverage, numberingStyle)} above limit). This is a pace estimate, not a guaranteed outcome.`,
        metricLabel: `Proj. ${formatMinorINR(item.projectedMonthEndMinor, numberingStyle)}`,
        ...(item.budget.category ? { category: item.budget.category } : {}),
      });
    }
  }

  // 3. Deterministic: Month-over-Month spending comparison
  if (monthOverMonthChangePercent !== null && currentMonthTotalMinor > 0) {
    if (monthOverMonthChangePercent >= 10) {
      insights.push({
        id: 'mom-increase',
        method: 'deterministic_metric',
        severity: 'warning',
        title: `Spending has increased by ${monthOverMonthChangePercent}% compared with last month`,
        detail: `${params.scopeLabel} recorded ${formatMinorINR(currentMonthTotalMinor, numberingStyle)} in ${monthContext.monthLabel} so far, compared with ${formatMinorINR(previousMonthTotalMinor, numberingStyle)} in the previous month.`,
        metricLabel: `+${monthOverMonthChangePercent}% MoM`,
      });
    } else if (monthOverMonthChangePercent <= -10) {
      insights.push({
        id: 'mom-decrease',
        method: 'deterministic_metric',
        severity: 'positive',
        title: `Spending is down ${Math.abs(monthOverMonthChangePercent)}% compared with last month`,
        detail: `${params.scopeLabel} has recorded ${formatMinorINR(currentMonthTotalMinor, numberingStyle)} so far in ${monthContext.monthLabel}, versus ${formatMinorINR(previousMonthTotalMinor, numberingStyle)} last month.`,
        metricLabel: `${monthOverMonthChangePercent}% MoM`,
      });
    } else {
      insights.push({
        id: 'mom-steady',
        method: 'deterministic_metric',
        severity: 'info',
        title: `Spending is tracking close to last month's level`,
        detail: `${params.scopeLabel} has spent ${formatMinorINR(currentMonthTotalMinor, numberingStyle)} so far in ${monthContext.monthLabel} versus ${formatMinorINR(previousMonthTotalMinor, numberingStyle)} last month (${monthOverMonthChangePercent >= 0 ? '+' : ''}${monthOverMonthChangePercent}%).`,
        metricLabel: `${monthOverMonthChangePercent >= 0 ? '+' : ''}${monthOverMonthChangePercent}% MoM`,
      });
    }
  }

  // 4. Statistical Benchmark: Category deviation vs trailing 3-month average
  const categoryAnomalies: Array<{
    category: ExpenseCategory;
    currentMinor: number;
    avgMinor: number;
    deltaPercent: number;
    absDeltaMinor: number;
    monthsCount: number;
  }> = [];

  for (const [category, currentMinor] of currentByCategory.entries()) {
    const histMap = trailingByCategoryMonth.get(category);
    if (!histMap || histMap.size === 0) continue;

    const monthsCount = histMap.size;
    let histSum = 0;
    for (const value of histMap.values()) {
      histSum += value;
    }
    const avgMinor = roundHalfUpDiv(histSum, monthsCount);
    if (avgMinor <= 0) continue;

    const deltaMinor = currentMinor - avgMinor;
    const absDeltaMinor = Math.abs(deltaMinor);
    const absPercent = roundHalfUpDiv(absDeltaMinor * 100, avgMinor);

    if (
      absPercent >= ANOMALY_MIN_PERCENT_DELTA &&
      absDeltaMinor >= ANOMALY_MIN_MINOR_DELTA
    ) {
      categoryAnomalies.push({
        category,
        currentMinor,
        avgMinor,
        deltaPercent: deltaMinor < 0 ? -absPercent : absPercent,
        absDeltaMinor,
        monthsCount,
      });
    }
  }

  categoryAnomalies
    .sort((a, b) => b.absDeltaMinor - a.absDeltaMinor)
    .slice(0, 2)
    .forEach((anomaly) => {
      const direction = anomaly.deltaPercent > 0 ? 'above' : 'below';
      const absPct = Math.abs(anomaly.deltaPercent);
      insights.push({
        id: `cat-anomaly-${anomaly.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        method: 'statistical_forecast',
        severity: anomaly.deltaPercent > 0 ? 'warning' : 'positive',
        title: `${anomaly.category} is ${absPct}% ${direction} its ${anomaly.monthsCount}-month average`,
        detail: `Current month spend is ${formatMinorINR(anomaly.currentMinor, numberingStyle)} against a ${anomaly.monthsCount}-month historical average of ${formatMinorINR(anomaly.avgMinor, numberingStyle)}. Historical averages reflect past habits and do not guarantee future spend.`,
        metricLabel: `${anomaly.deltaPercent > 0 ? '+' : ''}${anomaly.deltaPercent}% vs avg`,
        category: anomaly.category,
      });
    });

  // 5. Deterministic: Approaching threshold budgets (not already flagged by pace warning)
  for (const item of params.evaluatedBudgets) {
    if (item.status === 'approaching' && !item.likelyToExceedAtCurrentRate) {
      const label =
        item.budget.budgetKind === 'overall'
          ? `${params.scopeLabel} overall monthly budget`
          : item.budget.category;
      insights.push({
        id: `budget-approaching-${item.budget.id}`,
        method: 'deterministic_metric',
        severity: 'warning',
        title: `${label} is approaching its ${item.budget.warningThresholdPercent}% alert threshold`,
        detail: `${formatMinorINR(item.actualSpentMinor, numberingStyle)} of ${formatMinorINR(item.budget.limitMinor, numberingStyle)} used, leaving ${formatMinorINR(item.remainingMinor, numberingStyle)} remaining for ${monthContext.monthLabel}.`,
        metricLabel: `${item.percentConsumed}% used`,
        ...(item.budget.category ? { category: item.budget.category } : {}),
      });
    }
  }

  // 6. Goal Tracking: Behind pace, overdue, or near completion
  for (const goalEval of params.evaluatedGoals) {
    if (goalEval.computedStatus === 'overdue') {
      insights.push({
        id: `goal-overdue-${goalEval.goal.id}`,
        method: 'goal_tracking',
        severity: 'alert',
        title: `Goal "${goalEval.goal.name}" is past its target date`,
        detail: `${formatMinorINR(goalEval.remainingMinor, numberingStyle)} still remains toward the ${formatMinorINR(goalEval.goal.targetMinor, numberingStyle)} target (${goalEval.percentComplete}% saved). Consider updating the target date or monthly contribution.`,
        metricLabel: `${goalEval.percentComplete}% funded`,
      });
    } else if (goalEval.computedStatus === 'behind_pace') {
      const gapMinor = Math.max(
        0,
        goalEval.requiredMonthlyMinor - goalEval.goal.monthlyContributionMinor
      );
      insights.push({
        id: `goal-behind-${goalEval.goal.id}`,
        method: 'goal_tracking',
        severity: 'info',
        title: `Goal "${goalEval.goal.name}" needs +${formatMinorINR(gapMinor, numberingStyle)}/mo to meet target date`,
        detail: `To save the remaining ${formatMinorINR(goalEval.remainingMinor, numberingStyle)} over ~${goalEval.monthsRemaining} month${goalEval.monthsRemaining === 1 ? '' : 's'}, required pace is ${formatMinorINR(goalEval.requiredMonthlyMinor, numberingStyle)}/mo versus your planned ${formatMinorINR(goalEval.goal.monthlyContributionMinor, numberingStyle)}/mo.`,
        metricLabel: `${formatMinorINR(goalEval.requiredMonthlyMinor, numberingStyle)}/mo req.`,
      });
    } else if (
      goalEval.computedStatus === 'on_track' &&
      goalEval.percentComplete >= 80
    ) {
      insights.push({
        id: `goal-near-${goalEval.goal.id}`,
        method: 'goal_tracking',
        severity: 'positive',
        title: `Goal "${goalEval.goal.name}" is ${goalEval.percentComplete}% funded`,
        detail: `Only ${formatMinorINR(goalEval.remainingMinor, numberingStyle)} remains to reach your ${formatMinorINR(goalEval.goal.targetMinor, numberingStyle)} goal by ${goalEval.goal.targetDate}.`,
        metricLabel: `${goalEval.percentComplete}% funded`,
      });
    }
  }

  return {
    monthContext,
    currentMonthTotalMinor,
    previousMonthTotalMinor,
    monthOverMonthChangePercent,
    topCategories,
    insights: insights.slice(0, 8),
  };
}

/**
 * Constructs a strictly privacy-minimized, aggregated payload for optional Gemini explanations.
 * NEVER includes raw expense descriptions, merchant names, payment details, emails, or UIDs.
 */
export function buildSanitizedAiSummaryPayload(params: {
  scopeLabel: string;
  scopeType: BudgetScopeType;
  insightsBundle: SmartInsightsBundle;
  evaluatedBudgets: EvaluatedBudget[];
  evaluatedGoals: EvaluatedGoal[];
}): AiExplanationPayload {
  const toWholeInr = (minor: number): number => roundHalfUpDiv(Math.max(0, minor), 100);

  return {
    scopeLabel: params.scopeLabel.trim().slice(0, 60) || 'Personal Workspace',
    scopeType: params.scopeType,
    monthLabel: params.insightsBundle.monthContext.monthLabel,
    currencyCode: 'INR',
    currentMonthTotalInr: toWholeInr(params.insightsBundle.currentMonthTotalMinor),
    previousMonthTotalInr: toWholeInr(params.insightsBundle.previousMonthTotalMinor),
    monthOverMonthChangePercent: params.insightsBundle.monthOverMonthChangePercent,
    elapsedDays: params.insightsBundle.monthContext.elapsedDays,
    daysInMonth: params.insightsBundle.monthContext.daysInMonth,
    topCategories: params.insightsBundle.topCategories.slice(0, 5).map((cat) => ({
      category: cat.category,
      spentInr: toWholeInr(cat.spentMinor),
      sharePercent: cat.sharePercent,
    })),
    budgets: params.evaluatedBudgets.slice(0, 10).map((item) => ({
      label:
        item.budget.budgetKind === 'overall'
          ? 'Overall Monthly Budget'
          : item.budget.category,
      limitInr: toWholeInr(item.budget.limitMinor),
      actualSpentInr: toWholeInr(item.actualSpentMinor),
      percentConsumed: item.percentConsumed,
      status: item.status,
      projectedMonthEndInr: item.forecastReady
        ? toWholeInr(item.projectedMonthEndMinor)
        : null,
      likelyToExceedAtCurrentRate: item.likelyToExceedAtCurrentRate,
    })),
    goals: params.evaluatedGoals.slice(0, 8).map((item) => ({
      name: item.goal.name.slice(0, 60),
      targetInr: toWholeInr(item.goal.targetMinor),
      currentInr: toWholeInr(item.goal.currentMinor),
      percentComplete: item.percentComplete,
      computedStatus: item.computedStatus,
    })),
    deterministicInsights: params.insightsBundle.insights.slice(0, 6).map((item) => ({
      method: item.method,
      severity: item.severity,
      title: item.title.slice(0, 140),
      detail: item.detail.slice(0, 280),
    })),
  };
}
