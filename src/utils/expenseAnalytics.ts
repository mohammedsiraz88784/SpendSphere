import { ALL_CATEGORIES, ALL_PAYMENT_METHODS } from '../data/illustrativeData';
import type {
  ExpenseCategory,
  ExpenseFilterState,
  ExpenseVisibility,
  PaymentMethod,
  PersonalExpense,
  PersonalExpenseDraft,
} from '../types/finance';
import { parseMajorToMinor } from './money';

export const EXPENSE_CONSTRAINTS = {
  descriptionMinLength: 1,
  descriptionMaxLength: 140,
  merchantMaxLength: 80,
  expenseDatePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
} as const;

export const ALLOWED_VISIBILITIES: readonly ExpenseVisibility[] = [
  'private',
  'household_ready',
];

export interface ValidatedExpensePayload {
  amountMinor: number;
  currencyCode: 'INR';
  category: ExpenseCategory;
  description: string;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  merchant: string;
  visibility: ExpenseVisibility;
}

export type ValidationResult =
  | { ok: true; data: ValidatedExpensePayload }
  | { ok: false; errors: Record<string, string> };

/**
 * Verifies an ISO YYYY-MM-DD string corresponds to a real calendar date.
 */
export function isValidIsoDate(dateStr: string): boolean {
  if (!EXPENSE_CONSTRAINTS.expenseDatePattern.test(dateStr)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Validates and sanitizes a PersonalExpenseDraft using the exact schema
 * constraints enforced in firebase-blueprint.json and firestore.rules.
 */
export function validateExpenseDraft(draft: PersonalExpenseDraft): ValidationResult {
  const errors: Record<string, string> = {};

  const parsedAmount = parseMajorToMinor(draft.amountMajorInput);
  if (!parsedAmount.ok) {
    errors.amountMajorInput = parsedAmount.error;
  }

  const trimmedDescription = draft.description.trim();
  if (trimmedDescription.length < EXPENSE_CONSTRAINTS.descriptionMinLength) {
    errors.description = 'Description is required.';
  } else if (trimmedDescription.length > EXPENSE_CONSTRAINTS.descriptionMaxLength) {
    errors.description = `Description must be ${EXPENSE_CONSTRAINTS.descriptionMaxLength} characters or fewer.`;
  }

  const trimmedMerchant = draft.merchant.trim();
  if (trimmedMerchant.length > EXPENSE_CONSTRAINTS.merchantMaxLength) {
    errors.merchant = `Merchant must be ${EXPENSE_CONSTRAINTS.merchantMaxLength} characters or fewer.`;
  }

  if (!isValidIsoDate(draft.expenseDate)) {
    errors.expenseDate = 'Please choose a valid expense date.';
  }

  if (!ALL_CATEGORIES.includes(draft.category)) {
    errors.category = 'Please select a valid category.';
  }

  if (!ALL_PAYMENT_METHODS.includes(draft.paymentMethod)) {
    errors.paymentMethod = 'Please select a valid payment method.';
  }

  if (!ALLOWED_VISIBILITIES.includes(draft.visibility)) {
    errors.visibility = 'Please select a valid visibility setting.';
  }

  if (Object.keys(errors).length > 0 || !parsedAmount.ok) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      amountMinor: parsedAmount.amountMinor,
      currencyCode: 'INR',
      category: draft.category,
      description: trimmedDescription,
      expenseDate: draft.expenseDate,
      paymentMethod: draft.paymentMethod,
      merchant: trimmedMerchant,
      visibility: draft.visibility,
    },
  };
}

export const DEFAULT_EXPENSE_FILTERS: ExpenseFilterState = {
  searchQuery: '',
  dateFrom: '',
  dateTo: '',
  category: 'all',
  paymentMethod: 'all',
  minAmountMajor: '',
  maxAmountMajor: '',
  visibility: 'all',
  sortBy: 'date-desc',
};

/**
 * Filters and sorts personal expenses by search query, date range, category,
 * payment method, min/max amount (compared in exact minor units), and visibility.
 */
export function filterAndSortExpenses(
  expenses: PersonalExpense[],
  filters: ExpenseFilterState
): PersonalExpense[] {
  const query = filters.searchQuery.trim().toLowerCase();

  let minMinor: number | null = null;
  if (filters.minAmountMajor.trim() !== '') {
    const parsedMin = parseMajorToMinor(filters.minAmountMajor);
    if (parsedMin.ok) {
      minMinor = parsedMin.amountMinor;
    } else if (filters.minAmountMajor.trim() === '0') {
      minMinor = 0;
    }
  }

  let maxMinor: number | null = null;
  if (filters.maxAmountMajor.trim() !== '') {
    const parsedMax = parseMajorToMinor(filters.maxAmountMajor);
    if (parsedMax.ok) {
      maxMinor = parsedMax.amountMinor;
    }
  }

  const filtered = expenses.filter((expense) => {
    if (filters.category !== 'all' && expense.category !== filters.category) {
      return false;
    }
    if (
      filters.paymentMethod !== 'all' &&
      expense.paymentMethod !== filters.paymentMethod
    ) {
      return false;
    }
    if (filters.visibility !== 'all' && expense.visibility !== filters.visibility) {
      return false;
    }
    if (filters.dateFrom && expense.expenseDate < filters.dateFrom) {
      return false;
    }
    if (filters.dateTo && expense.expenseDate > filters.dateTo) {
      return false;
    }
    if (minMinor !== null && expense.amountMinor < minMinor) {
      return false;
    }
    if (maxMinor !== null && expense.amountMinor > maxMinor) {
      return false;
    }
    if (query) {
      const haystack = `${expense.description} ${expense.merchant ?? ''} ${expense.category} ${expense.paymentMethod}`.toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case 'date-asc':
        return a.expenseDate.localeCompare(b.expenseDate);
      case 'amount-desc':
        return b.amountMinor - a.amountMinor;
      case 'amount-asc':
        return a.amountMinor - b.amountMinor;
      case 'date-desc':
      default: {
        const dateCmp = b.expenseDate.localeCompare(a.expenseDate);
        if (dateCmp !== 0) return dateCmp;
        return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      }
    }
  });
}

export interface CategoryTotalSummary {
  category: ExpenseCategory;
  amountMinor: number;
  count: number;
  sharePercent: number;
}

export interface PaymentTotalSummary {
  paymentMethod: PaymentMethod;
  amountMinor: number;
  count: number;
  sharePercent: number;
}

export interface DailyTrendPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g., "06 Dec"
  amountMinor: number;
  count: number;
}

export interface MonthlyExpenseTrendPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g., "Dec 26"
  amountMinor: number;
  count: number;
}

export interface PersonalExpenseMetrics {
  totalExpenditureMinor: number;
  monthlyExpenditureMinor: number;
  activeMonthKey: string;
  activeMonthLabel: string;
  activeMonthCount: number;
  averageExpenseMinor: number;
  categoryTotals: CategoryTotalSummary[];
  paymentTotals: PaymentTotalSummary[];
  dailyTrends: DailyTrendPoint[];
  monthlyTrends: MonthlyExpenseTrendPoint[];
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Computes exact minor-unit totals, category breakdowns, payment mix,
 * 14-day daily spending trend, and 6-month monthly spending trend.
 */
export function calculateExpenseMetrics(
  expenses: PersonalExpense[],
  referenceDate: Date = new Date()
): PersonalExpenseMetrics {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth(); // 0-indexed
  const activeMonthKey = `${refYear}-${String(refMonth + 1).padStart(2, '0')}`;
  const activeMonthLabel = referenceDate.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  let totalExpenditureMinor = 0;
  let monthlyExpenditureMinor = 0;
  let activeMonthCount = 0;

  const categoryMap = new Map<ExpenseCategory, { amountMinor: number; count: number }>();
  const paymentMap = new Map<PaymentMethod, { amountMinor: number; count: number }>();
  const dailyMap = new Map<string, { amountMinor: number; count: number }>();
  const monthlyMap = new Map<string, { amountMinor: number; count: number }>();

  const seenIds = new Set<string>();
  let validCount = 0;

  for (const expense of expenses) {
    if (!expense || typeof expense.id !== 'string' || expense.id.trim() === '') {
      continue;
    }
    if (seenIds.has(expense.id)) continue;
    if (expense.currencyCode !== 'INR') continue;
    if (!Number.isInteger(expense.amountMinor) || expense.amountMinor <= 0) {
      continue;
    }
    if (!isValidIsoDate(expense.expenseDate)) continue;

    seenIds.add(expense.id);
    validCount += 1;
    totalExpenditureMinor += expense.amountMinor;

    const expenseMonthKey = expense.expenseDate.slice(0, 7);
    if (expenseMonthKey === activeMonthKey) {
      monthlyExpenditureMinor += expense.amountMinor;
      activeMonthCount += 1;
    }

    const catAgg = categoryMap.get(expense.category) ?? { amountMinor: 0, count: 0 };
    catAgg.amountMinor += expense.amountMinor;
    catAgg.count += 1;
    categoryMap.set(expense.category, catAgg);

    const payAgg = paymentMap.get(expense.paymentMethod) ?? { amountMinor: 0, count: 0 };
    payAgg.amountMinor += expense.amountMinor;
    payAgg.count += 1;
    paymentMap.set(expense.paymentMethod, payAgg);

    const dayAgg = dailyMap.get(expense.expenseDate) ?? { amountMinor: 0, count: 0 };
    dayAgg.amountMinor += expense.amountMinor;
    dayAgg.count += 1;
    dailyMap.set(expense.expenseDate, dayAgg);

    const monAgg = monthlyMap.get(expenseMonthKey) ?? { amountMinor: 0, count: 0 };
    monAgg.amountMinor += expense.amountMinor;
    monAgg.count += 1;
    monthlyMap.set(expenseMonthKey, monAgg);
  }

  const averageExpenseMinor =
    validCount > 0 ? Math.round(totalExpenditureMinor / validCount) : 0;

  const categoryTotals: CategoryTotalSummary[] = Array.from(categoryMap.entries())
    .map(([category, agg]) => ({
      category,
      amountMinor: agg.amountMinor,
      count: agg.count,
      sharePercent:
        totalExpenditureMinor > 0
          ? Math.round((agg.amountMinor / totalExpenditureMinor) * 100)
          : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  const paymentTotals: PaymentTotalSummary[] = Array.from(paymentMap.entries())
    .map(([paymentMethod, agg]) => ({
      paymentMethod,
      amountMinor: agg.amountMinor,
      count: agg.count,
      sharePercent:
        totalExpenditureMinor > 0
          ? Math.round((agg.amountMinor / totalExpenditureMinor) * 100)
          : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  // Build trailing 14-day daily trend ending at referenceDate
  const dailyTrends: DailyTrendPoint[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(refYear, refMonth, referenceDate.getDate() - offset);
    const iso = getTodayIsoDate(d);
    const agg = dailyMap.get(iso);
    dailyTrends.push({
      date: iso,
      label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      amountMinor: agg?.amountMinor ?? 0,
      count: agg?.count ?? 0,
    });
  }

  // Build trailing 6-month trend ending at referenceDate's month
  const monthlyTrends: MonthlyExpenseTrendPoint[] = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const d = new Date(refYear, refMonth - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const agg = monthlyMap.get(key);
    monthlyTrends.push({
      monthKey: key,
      label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      amountMinor: agg?.amountMinor ?? 0,
      count: agg?.count ?? 0,
    });
  }

  return {
    totalExpenditureMinor,
    monthlyExpenditureMinor,
    activeMonthKey,
    activeMonthLabel,
    activeMonthCount,
    averageExpenseMinor,
    categoryTotals,
    paymentTotals,
    dailyTrends,
    monthlyTrends,
  };
}
