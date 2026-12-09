import { describe, expect, it } from 'vitest';
import type {
  ExpenseGroup,
  GroupMemberRecord,
  PersonalExpense,
  SharedGroupExpense,
} from '../types/finance';
import {
  computeGroupAnalytics,
  createDefaultGroupFilters,
  resolveGroupDateWindows,
  sanitizeAndDeduplicateGroupExpenses,
  type GroupAnalyticsFilterState,
} from './groupAnalytics';

const REF_DATE = new Date(2026, 11, 15); // 15 Dec 2026

const TEST_GROUP: Pick<ExpenseGroup, 'id' | 'name' | 'monthlyPoolTargetMinor'> = {
  id: 'grp-sharma',
  name: 'Sharma Family',
  monthlyPoolTargetMinor: 2000000, // ₹20,000.00
};

const TEST_MEMBERS: GroupMemberRecord[] = [
  {
    userId: 'u-ananya',
    groupId: 'grp-sharma',
    displayName: 'Ananya Sharma',
    role: 'owner',
    invitedBy: 'u-ananya',
    joinedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    userId: 'u-rohit',
    groupId: 'grp-sharma',
    displayName: 'Rohit Sharma',
    role: 'member',
    invitedBy: 'u-ananya',
    joinedAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    userId: 'u-meera',
    groupId: 'grp-sharma',
    displayName: 'Meera Sharma',
    role: 'viewer',
    invitedBy: 'u-ananya',
    joinedAt: '2026-01-03T00:00:00.000Z',
    updatedAt: '2026-01-03T00:00:00.000Z',
  },
];

function makeSharedExpense(
  overrides: Partial<SharedGroupExpense> & Pick<SharedGroupExpense, 'id'>
): SharedGroupExpense {
  return {
    ownerId: 'u-ananya',
    ownerName: 'Ananya Sharma',
    groupId: 'grp-sharma',
    amountMinor: 100000, // ₹1,000.00
    currencyCode: 'INR',
    category: 'Groceries & Kirana',
    description: 'Shared kirana order',
    expenseDate: '2026-12-05',
    paymentMethod: 'UPI',
    visibility: 'group_shared',
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 4 Group Analytics Engine', () => {
  describe('Date window resolution & boundary consistency', () => {
    it('resolves current_month and previous_month cleanly with non-overlapping boundaries', () => {
      const current = resolveGroupDateWindows(
        {
          periodPreset: 'current_month',
          customStartDate: '2026-12-01',
          customEndDate: '2026-12-31',
        },
        REF_DATE
      );
      expect(current.valid).toBe(true);
      expect(current.current.startDate).toBe('2026-12-01');
      expect(current.current.endDate).toBe('2026-12-31');
      expect(current.current.days).toBe(31);
      expect(current.previous.startDate).toBe('2026-11-01');
      expect(current.previous.endDate).toBe('2026-11-30');
      expect(current.previous.days).toBe(30);

      const previous = resolveGroupDateWindows(
        {
          periodPreset: 'previous_month',
          customStartDate: '2026-12-01',
          customEndDate: '2026-12-31',
        },
        REF_DATE
      );
      expect(previous.valid).toBe(true);
      expect(previous.current.startDate).toBe('2026-11-01');
      expect(previous.current.endDate).toBe('2026-11-30');
      expect(previous.previous.startDate).toBe('2026-10-01');
      expect(previous.previous.endDate).toBe('2026-10-31');
    });

    it('computes exact equal-day non-overlapping previous period for custom ranges', () => {
      const res = resolveGroupDateWindows(
        {
          periodPreset: 'custom',
          customStartDate: '2026-12-01',
          customEndDate: '2026-12-10',
        },
        REF_DATE
      );
      expect(res.valid).toBe(true);
      expect(res.current.days).toBe(10);
      expect(res.previous.days).toBe(10);
      expect(res.previous.startDate).toBe('2026-11-21');
      expect(res.previous.endDate).toBe('2026-11-30');
    });

    it('rejects reversed custom date ranges safely', () => {
      const res = resolveGroupDateWindows(
        {
          periodPreset: 'custom',
          customStartDate: '2026-12-20',
          customEndDate: '2026-12-10',
        },
        REF_DATE
      );
      expect(res.valid).toBe(false);
      expect(res.error).toContain('Start date');
    });
  });

  describe('Duplicate prevention & strict private/cross-group exclusion', () => {
    it('deduplicates identical expense IDs and excludes private or cross-group expenses', () => {
      const valid1 = makeSharedExpense({ id: 'exp-1', amountMinor: 250050 });
      const duplicate1 = makeSharedExpense({ id: 'exp-1', amountMinor: 250050 });
      const otherGroup = makeSharedExpense({
        id: 'exp-other-grp',
        groupId: 'grp-friends',
        amountMinor: 999900,
      });
      const privateExpense: PersonalExpense = {
        id: 'priv-1',
        ownerId: 'u-ananya',
        amountMinor: 500000,
        currencyCode: 'INR',
        category: 'Shopping & Lifestyle',
        description: 'Private gift',
        expenseDate: '2026-12-05',
        paymentMethod: 'UPI',
        visibility: 'private',
        createdAt: '2026-12-05T11:00:00.000Z',
        updatedAt: '2026-12-05T11:00:00.000Z',
      };

      const sanitized = sanitizeAndDeduplicateGroupExpenses(
        [
          valid1,
          duplicate1,
          otherGroup,
          privateExpense as unknown as SharedGroupExpense,
        ],
        'grp-sharma'
      );

      expect(sanitized.expenses).toHaveLength(1);
      expect(sanitized.duplicateIdsIgnored).toBe(1);
      expect(sanitized.nonGroupRecordsExcluded).toBe(2);

      const analytics = computeGroupAnalytics({
        group: TEST_GROUP,
        members: TEST_MEMBERS,
        expenses: [
          valid1,
          duplicate1,
          otherGroup,
          privateExpense as unknown as SharedGroupExpense,
        ],
        filter: createDefaultGroupFilters(REF_DATE),
        referenceDate: REF_DATE,
      });

      expect(analytics.totalSharedMinor).toBe(250050);
      expect(analytics.transactionCount).toBe(1);
      expect(analytics.duplicateIdsIgnored).toBe(1);
      expect(analytics.nonGroupRecordsExcluded).toBe(2);
    });
  });

  describe('Group totals, member rankings, category totals, and filters', () => {
    const sampleExpenses: SharedGroupExpense[] = [
      // December 2026 (Current Month)
      makeSharedExpense({
        id: 'dec-1',
        ownerId: 'u-ananya',
        ownerName: 'Ananya Sharma',
        category: 'Groceries & Kirana',
        amountMinor: 850025, // ₹8,500.25
        expenseDate: '2026-12-01',
      }),
      makeSharedExpense({
        id: 'dec-2',
        ownerId: 'u-ananya',
        ownerName: 'Ananya Sharma',
        category: 'Utilities & Bills',
        amountMinor: 350075, // ₹3,500.75
        expenseDate: '2026-12-10',
      }),
      makeSharedExpense({
        id: 'dec-3',
        ownerId: 'u-rohit',
        ownerName: 'Rohit Sharma',
        category: 'Food Delivery',
        amountMinor: 500000, // ₹5,000.00
        expenseDate: '2026-12-14',
      }),
      // November 2026 (Previous Month)
      makeSharedExpense({
        id: 'nov-1',
        ownerId: 'u-ananya',
        ownerName: 'Ananya Sharma',
        category: 'Groceries & Kirana',
        amountMinor: 600000, // ₹6,000.00
        expenseDate: '2026-11-12',
      }),
      makeSharedExpense({
        id: 'nov-2',
        ownerId: 'u-rohit',
        ownerName: 'Rohit Sharma',
        category: 'Food Delivery',
        amountMinor: 400000, // ₹4,000.00
        expenseDate: '2026-11-25',
      }),
    ];

    it('computes exact integer-paise totals, rankings, shares, and category breakdown', () => {
      const result = computeGroupAnalytics({
        group: TEST_GROUP,
        members: TEST_MEMBERS,
        expenses: sampleExpenses,
        filter: createDefaultGroupFilters(REF_DATE),
        warningThresholdPercent: 80,
        referenceDate: REF_DATE,
      });

      // Exact integer paise sum: 850025 + 350075 + 500000 = 1700100 (₹17,001.00)
      expect(result.totalSharedMinor).toBe(1700100);
      expect(result.previousPeriodTotalMinor).toBe(1000000); // ₹10,000.00
      expect(result.periodChangeMinor).toBe(700100);
      expect(result.periodChangePercent).toBe(70); // +70%
      expect(result.transactionCount).toBe(3);

      // Highest-spending member & category
      expect(result.highestSpendingMember?.userId).toBe('u-ananya');
      expect(result.highestSpendingMember?.totalMinor).toBe(1200100);
      expect(result.highestSpendingCategory?.category).toBe('Groceries & Kirana');
      expect(result.highestSpendingCategory?.amountMinor).toBe(850025);
      expect(result.highestSpendingCategory?.sharePercent).toBe(50);

      // Leaderboard order & per-member breakdown
      expect(result.leaderboard.map((m) => [m.rank, m.userId, m.totalMinor])).toEqual([
        [1, 'u-ananya', 1200100],
        [2, 'u-rohit', 500000],
        [3, 'u-meera', 0],
      ]);
      expect(result.leaderboard[0].sharePercent).toBe(71);
      expect(result.leaderboard[0].changePercent).toBe(100); // 1200100 vs 600000
      expect(result.leaderboard[0].categoryBreakdown).toHaveLength(2);
      expect(result.leaderboard[0].categoryBreakdown[0].category).toBe(
        'Groceries & Kirana'
      );
      expect(result.leaderboard[1].changePercent).toBe(25); // 500000 vs 400000
      expect(result.leaderboard[2].changePercent).toBeNull(); // 0 prior -> null (no NaN)

      // Budget status: ₹17,001 / ₹20,000 = 85% >= 80% warning threshold -> approaching
      expect(result.budgetStatus?.utilizationPercent).toBe(85);
      expect(result.budgetStatus?.status).toBe('approaching');
      expect(result.budgetStatus?.remainingMinor).toBe(299900);

      // Deterministic insights must cover increase, top category, budget caution, and member shift
      expect(result.insights.some((i) => i.id === 'period-increase')).toBe(true);
      expect(result.insights.some((i) => i.id === 'top-category')).toBe(true);
      expect(result.insights.some((i) => i.id === 'budget-approaching')).toBe(true);
      expect(
        result.insights.some((i) => i.id === 'member-shift-u-ananya')
      ).toBe(true);
    });

    it('enforces custom date range inclusive boundaries accurately', () => {
      const filter: GroupAnalyticsFilterState = {
        periodPreset: 'custom',
        customStartDate: '2026-12-01',
        customEndDate: '2026-12-10',
        category: 'all',
        memberId: 'all',
      };

      const result = computeGroupAnalytics({
        group: TEST_GROUP,
        members: TEST_MEMBERS,
        expenses: sampleExpenses,
        filter,
        referenceDate: REF_DATE,
      });

      // Includes dec-1 (Dec 01) and dec-2 (Dec 10); excludes dec-3 (Dec 14)
      expect(result.totalSharedMinor).toBe(1200100);
      expect(result.filteredExpenses.map((e) => e.id)).toEqual(['dec-2', 'dec-1']);
      // Previous equivalent 10-day window is Nov 21 - Nov 30 -> includes nov-2 (Nov 25) only
      expect(result.previousPeriodTotalMinor).toBe(400000);
      // Prorated budget target for 10 days: round(2000000 * 10 / 30) = 666667
      expect(result.budgetStatus?.isProrated).toBe(true);
      expect(result.budgetStatus?.effectiveTargetMinor).toBe(666667);
      expect(result.budgetStatus?.status).toBe('exceeded');
    });

    it('filters cleanly by category and member while keeping full group budget accuracy', () => {
      const filter: GroupAnalyticsFilterState = {
        ...createDefaultGroupFilters(REF_DATE),
        category: 'Food Delivery',
        memberId: 'u-rohit',
      };

      const result = computeGroupAnalytics({
        group: TEST_GROUP,
        members: TEST_MEMBERS,
        expenses: sampleExpenses,
        filter,
        referenceDate: REF_DATE,
      });

      expect(result.totalSharedMinor).toBe(500000);
      expect(result.previousPeriodTotalMinor).toBe(400000);
      expect(result.periodChangePercent).toBe(25);
      expect(result.filteredExpenses.map((e) => e.id)).toEqual(['dec-3']);
      expect(result.leaderboard).toHaveLength(1);
      expect(result.leaderboard[0].userId).toBe('u-rohit');
      expect(result.budgetStatus?.isFilteredSubset).toBe(true);
      // Budget spent reflects full group period total (₹17,001), not filtered subset
      expect(result.budgetStatus?.spentMinor).toBe(1700100);
    });
  });

  describe('Empty states, ties, zero denominators, and unconfigured budgets', () => {
    it('handles empty group expenses without NaN, Infinity, or fabricated insights', () => {
      const result = computeGroupAnalytics({
        group: { ...TEST_GROUP, monthlyPoolTargetMinor: 0 },
        members: TEST_MEMBERS,
        expenses: [],
        filter: createDefaultGroupFilters(REF_DATE),
        referenceDate: REF_DATE,
      });

      expect(result.totalSharedMinor).toBe(0);
      expect(result.previousPeriodTotalMinor).toBe(0);
      expect(result.periodChangePercent).toBeNull();
      expect(result.averageExpenseMinor).toBe(0);
      expect(result.highestSpendingMember).toBeNull();
      expect(result.highestSpendingCategory).toBeNull();
      expect(result.budgetStatus).toBeNull();
      expect(result.insights).toEqual([]);
      expect(result.leaderboard.every((e) => e.sharePercent === 0)).toBe(true);
      expect(result.monthlyTrends).toHaveLength(6);
      expect(result.dailyTrends).toHaveLength(14);
    });

    it('assigns tied competition ranks when two members spend identical amounts', () => {
      const expenses = [
        makeSharedExpense({
          id: 't-1',
          ownerId: 'u-ananya',
          ownerName: 'Ananya Sharma',
          amountMinor: 300000,
          expenseDate: '2026-12-03',
        }),
        makeSharedExpense({
          id: 't-2',
          ownerId: 'u-rohit',
          ownerName: 'Rohit Sharma',
          amountMinor: 300000,
          expenseDate: '2026-12-04',
        }),
      ];

      const result = computeGroupAnalytics({
        group: TEST_GROUP,
        members: TEST_MEMBERS,
        expenses,
        filter: createDefaultGroupFilters(REF_DATE),
        referenceDate: REF_DATE,
      });

      expect(result.leaderboard.map((m) => [m.rank, m.userId])).toEqual([
        [1, 'u-ananya'],
        [1, 'u-rohit'],
        [3, 'u-meera'],
      ]);
    });
  });
});
