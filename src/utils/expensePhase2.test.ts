import { describe, expect, it } from 'vitest';
import type { PersonalExpense, PersonalExpenseDraft } from '../types/finance';
import {
  DEFAULT_EXPENSE_FILTERS,
  calculateExpenseMetrics,
  filterAndSortExpenses,
  validateExpenseDraft,
} from './expenseAnalytics';
import {
  formatMinorINR,
  formatMinorToMajorInput,
  parseMajorToMinor,
} from './money';

describe('Minor currency unit INR money utilities', () => {
  it('parses decimal INR strings to exact integer paise without float drift', () => {
    expect(parseMajorToMinor('19.99')).toEqual({ ok: true, amountMinor: 1999 });
    expect(parseMajorToMinor('0.10')).toEqual({ ok: true, amountMinor: 10 });
    expect(parseMajorToMinor('1250.5')).toEqual({ ok: true, amountMinor: 125050 });
    expect(parseMajorToMinor('₹1,24,500.75')).toEqual({
      ok: true,
      amountMinor: 12450075,
    });
    expect(parseMajorToMinor('500')).toEqual({ ok: true, amountMinor: 50000 });
  });

  it('rejects zero, negative, malformed, or overflowing amounts', () => {
    expect(parseMajorToMinor('')).toMatchObject({ ok: false });
    expect(parseMajorToMinor('0')).toMatchObject({ ok: false });
    expect(parseMajorToMinor('-100')).toMatchObject({ ok: false });
    expect(parseMajorToMinor('10.999')).toMatchObject({ ok: false });
    expect(parseMajorToMinor('abc')).toMatchObject({ ok: false });
    expect(parseMajorToMinor('999999999')).toMatchObject({ ok: false });
  });

  it('formats exact minor units into Indian and International rupee notation', () => {
    expect(formatMinorINR(12450075, 'indian')).toBe('₹1,24,500.75');
    expect(formatMinorINR(12450000, 'indian')).toBe('₹1,24,500');
    expect(formatMinorINR(12450075, 'international')).toBe('₹124,500.75');
    expect(formatMinorToMajorInput(125050)).toBe('1250.50');
    expect(formatMinorToMajorInput(50000)).toBe('500');
  });
});

describe('Personal expense input validation', () => {
  const validDraft: PersonalExpenseDraft = {
    amountMajorInput: '845.50',
    category: 'Food Delivery',
    description: 'Weekday dinner order',
    expenseDate: '2026-12-05',
    paymentMethod: 'UPI',
    merchant: 'Swiggy',
    visibility: 'private',
  };

  it('accepts valid expense drafts and outputs integer amountMinor + INR', () => {
    const result = validateExpenseDraft(validDraft);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.amountMinor).toBe(84550);
      expect(result.data.currencyCode).toBe('INR');
      expect(result.data.description).toBe('Weekday dinner order');
    }
  });

  it('rejects empty descriptions, invalid calendar dates, and oversized merchants', () => {
    const bad = validateExpenseDraft({
      ...validDraft,
      amountMajorInput: '0',
      description: '   ',
      expenseDate: '2026-02-30',
      merchant: 'M'.repeat(81),
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.amountMajorInput).toBeDefined();
      expect(bad.errors.description).toBeDefined();
      expect(bad.errors.expenseDate).toBeDefined();
      expect(bad.errors.merchant).toBeDefined();
    }
  });
});

describe('Filtering, CRUD state transformations, and expenditure calculations', () => {
  const sampleExpenses: PersonalExpense[] = [
    {
      id: 'exp-1',
      ownerId: 'user-1',
      amountMinor: 125050, // ₹1,250.50
      currencyCode: 'INR',
      category: 'Groceries & Kirana',
      description: 'Weekly organic produce',
      expenseDate: '2026-12-06',
      paymentMethod: 'UPI',
      merchant: 'BigBasket',
      visibility: 'private',
      createdAt: '2026-12-06T08:00:00.000Z',
      updatedAt: '2026-12-06T08:00:00.000Z',
    },
    {
      id: 'exp-2',
      ownerId: 'user-1',
      amountMinor: 64000, // ₹640.00
      currencyCode: 'INR',
      category: 'Food Delivery',
      description: 'Lunch bowl',
      expenseDate: '2026-12-04',
      paymentMethod: 'Credit Card',
      merchant: 'Swiggy',
      visibility: 'private',
      createdAt: '2026-12-04T12:30:00.000Z',
      updatedAt: '2026-12-04T12:30:00.000Z',
    },
    {
      id: 'exp-3',
      ownerId: 'user-1',
      amountMinor: 350000, // ₹3,500.00
      currencyCode: 'INR',
      category: 'Commute & Fuel',
      description: 'Petrol refill',
      expenseDate: '2026-11-20',
      paymentMethod: 'Credit Card',
      merchant: 'IndianOil',
      visibility: 'household_ready',
      createdAt: '2026-11-20T09:15:00.000Z',
      updatedAt: '2026-11-20T09:15:00.000Z',
    },
  ];

  it('filters accurately by date range, category, payment method, and min/max amount', () => {
    const byDate = filterAndSortExpenses(sampleExpenses, {
      ...DEFAULT_EXPENSE_FILTERS,
      dateFrom: '2026-12-01',
      dateTo: '2026-12-05',
    });
    expect(byDate.map((e) => e.id)).toEqual(['exp-2']);

    const byCategoryAndPayment = filterAndSortExpenses(sampleExpenses, {
      ...DEFAULT_EXPENSE_FILTERS,
      category: 'Commute & Fuel',
      paymentMethod: 'Credit Card',
    });
    expect(byCategoryAndPayment.map((e) => e.id)).toEqual(['exp-3']);

    const byAmountRange = filterAndSortExpenses(sampleExpenses, {
      ...DEFAULT_EXPENSE_FILTERS,
      minAmountMajor: '700',
      maxAmountMajor: '2000',
    });
    expect(byAmountRange.map((e) => e.id)).toEqual(['exp-1']);
  });

  it('calculates exact total, monthly, category, daily, and monthly trend metrics', () => {
    const refDate = new Date(2026, 11, 6); // 06 Dec 2026
    const metrics = calculateExpenseMetrics(sampleExpenses, refDate);

    // 125050 + 64000 + 350000 = 539050 paise (₹5,390.50)
    expect(metrics.totalExpenditureMinor).toBe(539050);
    // Dec 2026: 125050 + 64000 = 189050 paise (₹1,890.50)
    expect(metrics.monthlyExpenditureMinor).toBe(189050);
    expect(metrics.activeMonthCount).toBe(2);

    // Top category should be Commute & Fuel (350000)
    expect(metrics.categoryTotals[0].category).toBe('Commute & Fuel');
    expect(metrics.categoryTotals[0].amountMinor).toBe(350000);

    // Daily trend has 14 days ending 2026-12-06
    expect(metrics.dailyTrends).toHaveLength(14);
    const dec6 = metrics.dailyTrends.find((d) => d.date === '2026-12-06');
    expect(dec6?.amountMinor).toBe(125050);

    // Monthly trend has 6 months with Nov and Dec populated
    expect(metrics.monthlyTrends).toHaveLength(6);
    const nov = metrics.monthlyTrends.find((m) => m.monthKey === '2026-11');
    const dec = metrics.monthlyTrends.find((m) => m.monthKey === '2026-12');
    expect(nov?.amountMinor).toBe(350000);
    expect(dec?.amountMinor).toBe(189050);
  });

  it('handles edit and delete cleanly in derived totals', () => {
    const edited = sampleExpenses.map((e) =>
      e.id === 'exp-2' ? { ...e, amountMinor: 100000 } : e
    );
    const afterDelete = edited.filter((e) => e.id !== 'exp-3');
    const metrics = calculateExpenseMetrics(afterDelete, new Date(2026, 11, 6));
    expect(metrics.totalExpenditureMinor).toBe(225050);
    expect(metrics.monthlyExpenditureMinor).toBe(225050);
  });
});
