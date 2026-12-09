import { describe, expect, it } from 'vitest';
import type {
  PersistentBudget,
  PersistentGoal,
  PersonalExpense,
  SharedGroupExpense,
} from '../types/finance';
import {
  buildSanitizedAiSummaryPayload,
  evaluateBudgets,
  evaluateGoals,
  generateSmartInsights,
  validateBudgetDraft,
  validateGoalDraft,
} from './budgetsAndInsights';

function makePersonalExpense(
  overrides: Partial<PersonalExpense>
): PersonalExpense {
  return {
    id: overrides.id ?? 'exp-1',
    ownerId: overrides.ownerId ?? 'uid-a',
    amountMinor: overrides.amountMinor ?? 100_000, // ₹1,000
    currencyCode: 'INR',
    category: overrides.category ?? 'Food Delivery',
    description: overrides.description ?? 'Private dinner order',
    expenseDate: overrides.expenseDate ?? '2026-12-05',
    paymentMethod: overrides.paymentMethod ?? 'UPI',
    merchant: overrides.merchant ?? 'Swiggy',
    visibility: overrides.visibility ?? 'private',
    createdAt: null,
    updatedAt: null,
  };
}

function makeGroupExpense(
  overrides: Partial<SharedGroupExpense>
): SharedGroupExpense {
  return {
    id: overrides.id ?? 'gexp-1',
    ownerId: overrides.ownerId ?? 'uid-a',
    ownerName: overrides.ownerName ?? 'Aarav',
    groupId: overrides.groupId ?? 'grp-family',
    amountMinor: overrides.amountMinor ?? 200_000, // ₹2,000
    currencyCode: 'INR',
    category: overrides.category ?? 'Groceries & Kirana',
    description: overrides.description ?? 'Monthly kirana basket',
    expenseDate: overrides.expenseDate ?? '2026-12-06',
    paymentMethod: overrides.paymentMethod ?? 'UPI',
    merchant: overrides.merchant ?? 'DMart',
    visibility: 'group_shared',
    createdAt: null,
    updatedAt: null,
  };
}

function makeBudget(overrides: Partial<PersistentBudget>): PersistentBudget {
  return {
    id: overrides.id ?? 'bud-1',
    scopeType: overrides.scopeType ?? 'personal',
    ownerId: overrides.ownerId ?? 'uid-a',
    groupId: overrides.groupId ?? '',
    budgetKind: overrides.budgetKind ?? 'category',
    category: overrides.category ?? 'Food Delivery',
    limitMinor: overrides.limitMinor ?? 500_000, // ₹5,000
    currencyCode: 'INR',
    warningThresholdPercent: overrides.warningThresholdPercent ?? 80,
    createdAt: null,
    updatedAt: null,
  };
}

function makeGoal(overrides: Partial<PersistentGoal>): PersistentGoal {
  return {
    id: overrides.id ?? 'goal-1',
    scopeType: overrides.scopeType ?? 'personal',
    ownerId: overrides.ownerId ?? 'uid-a',
    ownerName: overrides.ownerName ?? 'Aarav',
    groupId: overrides.groupId ?? '',
    name: overrides.name ?? 'Emergency Fund',
    targetMinor: overrides.targetMinor ?? 10_000_000, // ₹1,00,000
    currentMinor: overrides.currentMinor ?? 4_000_000, // ₹40,000
    monthlyContributionMinor: overrides.monthlyContributionMinor ?? 1_000_000, // ₹10,000/mo
    targetDate: overrides.targetDate ?? '2027-06-09',
    status: overrides.status ?? 'active',
    currencyCode: 'INR',
    createdAt: null,
    updatedAt: null,
  };
}

describe('Phase 6: Budgets, Goals, Forecasting & Smart Insights Engine', () => {
  const refDate = new Date(2026, 11, 10); // Dec 10, 2026 (10 of 31 days elapsed)

  describe('Budget validation & deterministic evaluation', () => {
    it('prevents duplicate overall or duplicate category budgets within the same scope', () => {
      const existing = [
        makeBudget({ id: 'b-overall', budgetKind: 'overall', category: '' }),
        makeBudget({
          id: 'b-food',
          budgetKind: 'category',
          category: 'Food Delivery',
        }),
      ];

      const dupOverall = validateBudgetDraft(
        {
          budgetKind: 'overall',
          category: '',
          limitMajorInput: '40000',
          warningThresholdPercent: 80,
          notes: '',
        },
        existing
      );
      expect(dupOverall.ok).toBe(false);

      const dupCat = validateBudgetDraft(
        {
          budgetKind: 'category',
          category: 'Food Delivery',
          limitMajorInput: '6000',
          warningThresholdPercent: 80,
          notes: '',
        },
        existing
      );
      expect(dupCat.ok).toBe(false);

      // Editing the same budget ID is allowed
      const editExisting = validateBudgetDraft(
        {
          budgetKind: 'category',
          category: 'Food Delivery',
          limitMajorInput: '6500.50',
          warningThresholdPercent: 85,
          notes: 'Updated cap',
        },
        existing,
        'b-food'
      );
      expect(editExisting.ok).toBe(true);
      expect(editExisting.value?.limitMinor).toBe(650_050);
    });

    it('calculates exact integer paise spent, remaining, overage, percent consumed, and statuses', () => {
      const budgets: PersistentBudget[] = [
        makeBudget({
          id: 'b-overall',
          budgetKind: 'overall',
          category: '',
          limitMinor: 1_000_000, // ₹10,000
          warningThresholdPercent: 80,
        }),
        makeBudget({
          id: 'b-food',
          budgetKind: 'category',
          category: 'Food Delivery',
          limitMinor: 300_000, // ₹3,000
          warningThresholdPercent: 80,
        }),
        makeBudget({
          id: 'b-commute',
          budgetKind: 'category',
          category: 'Commute & Fuel',
          limitMinor: 200_000, // ₹2,000
          warningThresholdPercent: 80,
        }),
      ];

      const expenses: PersonalExpense[] = [
        makePersonalExpense({
          id: 'e1',
          category: 'Food Delivery',
          amountMinor: 350_000, // ₹3,500 (exceeds ₹3,000 by ₹500)
          expenseDate: '2026-12-02',
        }),
        // Duplicate ID should NOT be double-counted
        makePersonalExpense({
          id: 'e1',
          category: 'Food Delivery',
          amountMinor: 350_000,
          expenseDate: '2026-12-02',
        }),
        makePersonalExpense({
          id: 'e2',
          category: 'Commute & Fuel',
          amountMinor: 170_000, // ₹1,700 (85% -> approaching)
          expenseDate: '2026-12-04',
        }),
        // Previous month expense must be ignored for December budget evaluation
        makePersonalExpense({
          id: 'e3',
          category: 'Food Delivery',
          amountMinor: 900_000,
          expenseDate: '2026-11-20',
        }),
      ];

      const evaluated = evaluateBudgets({
        budgets,
        expenses,
        scopeType: 'personal',
        referenceDate: refDate,
      });

      const overall = evaluated.find((e) => e.budget.id === 'b-overall')!;
      const food = evaluated.find((e) => e.budget.id === 'b-food')!;
      const commute = evaluated.find((e) => e.budget.id === 'b-commute')!;

      expect(overall.actualSpentMinor).toBe(520_000);
      expect(overall.remainingMinor).toBe(480_000);
      expect(overall.overageMinor).toBe(0);
      expect(overall.percentConsumed).toBe(52);
      expect(overall.status).toBe('on_track');

      expect(food.actualSpentMinor).toBe(350_000);
      expect(food.remainingMinor).toBe(0);
      expect(food.overageMinor).toBe(50_000);
      expect(food.percentConsumed).toBe(117);
      expect(food.status).toBe('exceeded');

      expect(commute.actualSpentMinor).toBe(170_000);
      expect(commute.remainingMinor).toBe(30_000);
      expect(commute.percentConsumed).toBe(85);
      expect(commute.status).toBe('approaching');
    });

    it('strictly isolates group budgets from private expenses and other groups', () => {
      const groupBudget = makeBudget({
        id: 'gb-1',
        scopeType: 'group',
        groupId: 'grp-family',
        budgetKind: 'overall',
        category: '',
        limitMinor: 1_000_000,
      });

      const mixedExpenses = [
        makeGroupExpense({
          id: 'g1',
          groupId: 'grp-family',
          amountMinor: 400_000,
          expenseDate: '2026-12-05',
        }),
        // Private expense must NEVER be counted in group budgets
        makePersonalExpense({
          id: 'p1',
          amountMinor: 900_000,
          expenseDate: '2026-12-05',
        }),
        // Expense from another group must NEVER be counted
        makeGroupExpense({
          id: 'g2',
          groupId: 'grp-friends',
          amountMinor: 700_000,
          expenseDate: '2026-12-05',
        }),
      ];

      const evaluated = evaluateBudgets({
        budgets: [groupBudget],
        expenses: mixedExpenses,
        scopeType: 'group',
        groupId: 'grp-family',
        referenceDate: refDate,
      });

      expect(evaluated[0].actualSpentMinor).toBe(400_000);
      expect(evaluated[0].percentConsumed).toBe(40);
    });
  });

  describe('Statistical pace forecasting & historical anomalies', () => {
    it('flags a budget likely to exceed at current run-rate after 3+ elapsed days', () => {
      const groupBudget = makeBudget({
        id: 'gb-groceries',
        scopeType: 'group',
        groupId: 'grp-family',
        budgetKind: 'category',
        category: 'Groceries & Kirana',
        limitMinor: 1_000_000, // ₹10,000
      });

      // ₹5,000 spent by Dec 10 -> ₹500/day -> projected 31-day spend = ₹15,500 > ₹10,000
      const expenses = [
        makeGroupExpense({
          id: 'g1',
          groupId: 'grp-family',
          category: 'Groceries & Kirana',
          amountMinor: 500_000,
          expenseDate: '2026-12-08',
        }),
      ];

      const evaluated = evaluateBudgets({
        budgets: [groupBudget],
        expenses,
        scopeType: 'group',
        groupId: 'grp-family',
        referenceDate: refDate,
      });

      expect(evaluated[0].forecastReady).toBe(true);
      expect(evaluated[0].dailyRunRateMinor).toBe(50_000);
      expect(evaluated[0].projectedMonthEndMinor).toBe(1_550_000);
      expect(evaluated[0].likelyToExceedAtCurrentRate).toBe(true);

      // Day 1 guard: do not fire pace forecast on day 1 of the month
      const day1Eval = evaluateBudgets({
        budgets: [groupBudget],
        expenses,
        scopeType: 'group',
        groupId: 'grp-family',
        referenceDate: new Date(2026, 11, 1),
      });
      expect(day1Eval[0].forecastReady).toBe(false);
      expect(day1Eval[0].likelyToExceedAtCurrentRate).toBe(false);
    });

    it('generates deterministic MoM, budget exceeded, pace forecast, and 3-month anomaly insights', () => {
      const budgets = [
        makeBudget({
          id: 'b-dining',
          budgetKind: 'category',
          category: 'Dining & Cafes',
          limitMinor: 400_000, // ₹4,000
        }),
      ];

      const expenses: PersonalExpense[] = [
        // Current month: Dining ₹3,000 by Dec 10 (pace -> ₹9,300 > ₹4,000), Food ₹5,000 (vs ₹2,000 3-mo avg = +150%)
        makePersonalExpense({
          id: 'c1',
          category: 'Dining & Cafes',
          amountMinor: 300_000,
          expenseDate: '2026-12-06',
        }),
        makePersonalExpense({
          id: 'c2',
          category: 'Food Delivery',
          amountMinor: 500_000,
          expenseDate: '2026-12-07',
        }),
        // Previous month total = ₹6,000 -> Current ₹8,000 is +33% MoM
        makePersonalExpense({
          id: 'p1',
          category: 'Food Delivery',
          amountMinor: 200_000,
          expenseDate: '2026-11-12',
        }),
        makePersonalExpense({
          id: 'p2',
          category: 'Groceries & Kirana',
          amountMinor: 400_000,
          expenseDate: '2026-11-15',
        }),
        // Earlier trailing months for Food Delivery average = ₹2,000
        makePersonalExpense({
          id: 'p3',
          category: 'Food Delivery',
          amountMinor: 200_000,
          expenseDate: '2026-10-12',
        }),
        makePersonalExpense({
          id: 'p4',
          category: 'Food Delivery',
          amountMinor: 200_000,
          expenseDate: '2026-09-12',
        }),
      ];

      const evaluatedBudgets = evaluateBudgets({
        budgets,
        expenses,
        scopeType: 'personal',
        referenceDate: refDate,
      });

      const bundle = generateSmartInsights({
        scopeLabel: 'Personal',
        scopeType: 'personal',
        expenses,
        evaluatedBudgets,
        evaluatedGoals: [],
        referenceDate: refDate,
      });

      expect(bundle.monthOverMonthChangePercent).toBe(33);
      expect(
        bundle.insights.some(
          (i) =>
            i.id === 'budget-pace-b-dining' && i.method === 'statistical_forecast'
        )
      ).toBe(true);
      expect(
        bundle.insights.some(
          (i) =>
            i.id === 'mom-increase' && i.method === 'deterministic_metric'
        )
      ).toBe(true);
      expect(
        bundle.insights.some(
          (i) =>
            i.category === 'Food Delivery' &&
            i.method === 'statistical_forecast' &&
            i.title.includes('150% above')
        )
      ).toBe(true);
    });
  });

  describe('Savings goal validation & pace tracking', () => {
    it('validates goal inputs and computes on_track, behind_pace, completed, overdue, and paused statuses', () => {
      const valid = validateGoalDraft({
        name: 'Education Reserve',
        targetMajorInput: '250000',
        currentMajorInput: '50000',
        monthlyContributionMajorInput: '15000',
        targetDate: '2027-12-31',
        status: 'active',
        notes: 'SIP savings',
      });
      expect(valid.ok).toBe(true);
      expect(valid.value?.targetMinor).toBe(25_000_000);

      const goals: PersistentGoal[] = [
        // Remaining ₹60,000 over ~6 months => req ₹10,000/mo, planned ₹10,000 => on_track
        makeGoal({ id: 'g-on-track', monthlyContributionMinor: 1_000_000 }),
        // Planned ₹4,000/mo < req ₹10,000/mo => behind_pace
        makeGoal({ id: 'g-behind', monthlyContributionMinor: 400_000 }),
        // Target date in past => overdue
        makeGoal({ id: 'g-overdue', targetDate: '2026-11-01' }),
        // Fully funded => completed
        makeGoal({
          id: 'g-done',
          targetMinor: 5_000_000,
          currentMinor: 5_000_000,
        }),
        // Explicitly paused => paused
        makeGoal({ id: 'g-paused', status: 'paused' }),
      ];

      const evaluated = evaluateGoals({ goals, referenceDate: refDate });
      const byId = Object.fromEntries(evaluated.map((g) => [g.goal.id, g]));

      expect(byId['g-on-track'].computedStatus).toBe('on_track');
      expect(byId['g-on-track'].percentComplete).toBe(40);
      expect(byId['g-behind'].computedStatus).toBe('behind_pace');
      expect(byId['g-overdue'].computedStatus).toBe('overdue');
      expect(byId['g-done'].computedStatus).toBe('completed');
      expect(byId['g-done'].remainingMinor).toBe(0);
      expect(byId['g-paused'].computedStatus).toBe('paused');
    });
  });

  describe('Privacy-minimized AI explanation payload', () => {
    it('strips raw descriptions, merchants, emails, and UIDs from AI summary payload', () => {
      const secretDescription = 'CONFIDENTIAL_MEDICAL_CLINIC_VISIT_XYZ';
      const secretMerchant = 'PRIVATE_PHARMACY_123';
      const expenses = [
        makePersonalExpense({
          id: 'e-secret',
          ownerId: 'uid-secret-user-99',
          category: 'Healthcare',
          amountMinor: 250_000,
          description: secretDescription,
          merchant: secretMerchant,
          expenseDate: '2026-12-08',
        }),
      ];
      const budgets = [
        makeBudget({
          id: 'b-health',
          ownerId: 'uid-secret-user-99',
          category: 'Healthcare',
          limitMinor: 200_000,
        }),
      ];

      const evaluatedBudgets = evaluateBudgets({
        budgets,
        expenses,
        scopeType: 'personal',
        referenceDate: refDate,
      });
      const insightsBundle = generateSmartInsights({
        scopeLabel: 'Personal',
        scopeType: 'personal',
        expenses,
        evaluatedBudgets,
        evaluatedGoals: [],
        referenceDate: refDate,
      });
      const payload = buildSanitizedAiSummaryPayload({
        scopeLabel: 'Personal',
        scopeType: 'personal',
        insightsBundle,
        evaluatedBudgets,
        evaluatedGoals: [],
      });

      const serialized = JSON.stringify(payload);
      expect(serialized).not.toContain(secretDescription);
      expect(serialized).not.toContain(secretMerchant);
      expect(serialized).not.toContain('uid-secret-user-99');
      expect(payload.currentMonthTotalInr).toBe(2500);
      expect(payload.budgets[0].actualSpentInr).toBe(2500);
      expect(payload.budgets[0].limitInr).toBe(2000);
    });
  });
});
