import { describe, expect, it } from 'vitest';
import type {
  PersonalExpense,
  SharedGroupExpense,
  SimulationGoalConfig,
  SimulationScenario,
} from '../types/finance';
import {
  calculateFinancialImpact,
  calculateGoalContributionImpact,
  compareSimulationScenarios,
  computeCategoryBaselineFromExpenses,
  resolveHistoricalPeriodWindow,
  roundHalfUpDiv,
  validateSimulationScenarioInput,
} from './financialSimulator';

const REF_DATE = new Date(2026, 11, 9); // 09 Dec 2026

function makePersonalExpense(
  overrides: Partial<PersonalExpense> & Pick<PersonalExpense, 'id'>
): PersonalExpense {
  return {
    ownerId: 'u-1',
    amountMinor: 500000,
    currencyCode: 'INR',
    category: 'Food Delivery',
    description: 'Swiggy dinner',
    expenseDate: '2026-12-04',
    paymentMethod: 'UPI',
    visibility: 'private',
    createdAt: '2026-12-04T12:00:00.000Z',
    updatedAt: '2026-12-04T12:00:00.000Z',
    ...overrides,
  };
}

function makeSharedExpense(
  overrides: Partial<SharedGroupExpense> & Pick<SharedGroupExpense, 'id'>
): SharedGroupExpense {
  return {
    ownerId: 'u-1',
    ownerName: 'Aarav',
    groupId: 'grp-family',
    amountMinor: 1000000,
    currencyCode: 'INR',
    category: 'Food Delivery',
    description: 'Family weekend order',
    expenseDate: '2026-12-05',
    paymentMethod: 'UPI',
    visibility: 'group_shared',
    createdAt: '2026-12-05T12:00:00.000Z',
    updatedAt: '2026-12-05T12:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 5 Financial Impact Simulator Engine', () => {
  describe('Core deterministic formulas & integer paise rounding', () => {
    it('matches the canonical ₹10,000 Food Delivery -20% scenario exactly', () => {
      const impact = calculateFinancialImpact(1_000_000, 20); // ₹10,000.00, 20%
      expect(impact.baselineMonthlyMinor).toBe(1_000_000);
      expect(impact.reductionPercent).toBe(20);
      expect(impact.monthlySavingsMinor).toBe(200_000); // ₹2,000.00
      expect(impact.annualSavingsMinor).toBe(2_400_000); // ₹24,000.00
      expect(impact.revisedMonthlyMinor).toBe(800_000); // ₹8,000.00
      expect(impact.revisedAnnualMinor).toBe(9_600_000); // ₹96,000.00
      expect(impact.monthlySavingsMinor + impact.revisedMonthlyMinor).toBe(
        impact.baselineMonthlyMinor
      );
    });

    it('uses exact half-up paise rounding and preserves baseline === savings + revised', () => {
      // ₹10.05 (1005 paise) * 10% = 100.5 paise -> half-up = 101 paise (₹1.01)
      const case1 = calculateFinancialImpact(1005, 10);
      expect(case1.monthlySavingsMinor).toBe(101);
      expect(case1.revisedMonthlyMinor).toBe(904);
      expect(case1.monthlySavingsMinor + case1.revisedMonthlyMinor).toBe(1005);
      expect(case1.annualSavingsMinor).toBe(1212);

      // ₹333.33 (33333 paise) * 15% = 4999.95 paise -> half-up = 5000 paise (₹50.00)
      const case2 = calculateFinancialImpact(33333, 15);
      expect(case2.monthlySavingsMinor).toBe(5000);
      expect(case2.revisedMonthlyMinor).toBe(28333);
      expect(case2.monthlySavingsMinor + case2.revisedMonthlyMinor).toBe(33333);

      // 0% and 100% bounds
      expect(calculateFinancialImpact(500000, 0).monthlySavingsMinor).toBe(0);
      expect(calculateFinancialImpact(500000, 100).revisedMonthlyMinor).toBe(0);
      expect(calculateFinancialImpact(500000, 100).monthlySavingsMinor).toBe(500000);

      // Half-up division helper
      expect(roundHalfUpDiv(10, 3)).toBe(3);
      expect(roundHalfUpDiv(11, 3)).toBe(4);
      expect(roundHalfUpDiv(5, 2)).toBe(3);
    });
  });

  describe('Historical baseline extraction, privacy scoping & insufficient data handling', () => {
    it('resolves historical period windows accurately across 1, 3, and 6 months', () => {
      const m1 = resolveHistoricalPeriodWindow('current_month', REF_DATE);
      expect(m1.startDate).toBe('2026-12-01');
      expect(m1.endDate).toBe('2026-12-31');
      expect(m1.monthsCount).toBe(1);

      const prev = resolveHistoricalPeriodWindow('previous_month', REF_DATE);
      expect(prev.startDate).toBe('2026-11-01');
      expect(prev.endDate).toBe('2026-11-30');

      const m3 = resolveHistoricalPeriodWindow('last_3_months', REF_DATE);
      expect(m3.startDate).toBe('2026-10-01');
      expect(m3.endDate).toBe('2026-12-31');
      expect(m3.monthsCount).toBe(3);

      const m6 = resolveHistoricalPeriodWindow('last_6_months', REF_DATE);
      expect(m6.startDate).toBe('2026-07-01');
      expect(m6.endDate).toBe('2026-12-31');
      expect(m6.monthsCount).toBe(6);
    });

    it('computes 3-month average from actual history and deduplicates IDs', () => {
      const expenses = [
        makePersonalExpense({
          id: 'p-1',
          amountMinor: 900_000,
          expenseDate: '2026-10-15',
        }),
        makePersonalExpense({
          id: 'p-2',
          amountMinor: 1_200_000,
          expenseDate: '2026-11-12',
        }),
        makePersonalExpense({
          id: 'p-3',
          amountMinor: 900_000,
          expenseDate: '2026-12-02',
        }),
        // Duplicate ID must be ignored
        makePersonalExpense({
          id: 'p-3',
          amountMinor: 900_000,
          expenseDate: '2026-12-02',
        }),
      ];

      const baseline = computeCategoryBaselineFromExpenses({
        expenses,
        scopeType: 'personal',
        category: 'Food Delivery',
        periodPreset: 'last_3_months',
        referenceDate: REF_DATE,
      });

      expect(baseline.baselineSource).toBe('actual_history');
      expect(baseline.expenseCount).toBe(3);
      expect(baseline.monthsWithData).toBe(3);
      expect(baseline.hasSufficientData).toBe(true);
      expect(baseline.periodTotalMinor).toBe(3_000_000);
      expect(baseline.effectiveBaselineMinor).toBe(1_000_000); // ₹10,000/mo avg
    });

    it('strictly enforces scope isolation and falls back transparently on insufficient history', () => {
      const privateItem = makePersonalExpense({
        id: 'priv-1',
        amountMinor: 800_000,
        expenseDate: '2026-12-03',
      });
      const otherGroupItem = makeSharedExpense({
        id: 'other-grp-1',
        groupId: 'grp-other',
        amountMinor: 700_000,
        expenseDate: '2026-12-03',
      });

      // Querying grp-family with only private + other-group records -> 0 authorized matches -> illustrative fallback
      const groupBaseline = computeCategoryBaselineFromExpenses({
        expenses: [privateItem, otherGroupItem],
        scopeType: 'group',
        groupId: 'grp-family',
        category: 'Food Delivery',
        periodPreset: 'current_month',
        referenceDate: REF_DATE,
      });

      expect(groupBaseline.expenseCount).toBe(0);
      expect(groupBaseline.isIllustrativeFallback).toBe(true);
      expect(groupBaseline.baselineSource).toBe('illustrative_estimate');
      expect(groupBaseline.effectiveBaselineMinor).toBe(1_000_000);
      expect(groupBaseline.sufficiencyMessage).toContain('illustrative estimate');
    });

    it('flags limited history when a 3-month average only has 1 month of recorded data', () => {
      const expenses = [
        makePersonalExpense({
          id: 'p-only-dec',
          amountMinor: 600_000,
          expenseDate: '2026-12-02',
        }),
      ];
      const baseline = computeCategoryBaselineFromExpenses({
        expenses,
        scopeType: 'personal',
        category: 'Food Delivery',
        periodPreset: 'last_3_months',
        referenceDate: REF_DATE,
      });

      expect(baseline.baselineSource).toBe('actual_history');
      expect(baseline.hasSufficientData).toBe(false);
      expect(baseline.effectiveBaselineMinor).toBe(200_000); // 600,000 / 3
      expect(baseline.sufficiencyMessage).toContain('Limited history');
    });
  });

  describe('Goal contribution impact, scenario validation & multi-scenario comparison', () => {
    it('calculates exact goal acceleration and coverage percentage', () => {
      const goal: SimulationGoalConfig = {
        id: 'goal-holiday',
        title: 'Family Holiday',
        targetMinor: 12_000_000, // ₹1,20,000
        currentMinor: 6_000_000, // ₹60,000 saved -> ₹60,000 remaining
        monthlyContributionMinor: 600_000, // ₹6,000/mo -> 10 months normally
      };

      const impact = calculateGoalContributionImpact(400_000, goal); // +₹4,000/mo -> ₹10,000/mo -> 6 months
      expect(impact.remainingMinor).toBe(6_000_000);
      expect(impact.annualContributionMinor).toBe(4_800_000);
      expect(impact.annualCoveragePercent).toBe(80);
      expect(impact.monthsWithoutSimulation).toBe(10);
      expect(impact.monthsWithSimulation).toBe(6);
      expect(impact.monthsSaved).toBe(4);
      expect(impact.monthsFromSavingsAlone).toBe(15);
    });

    it('validates scenario drafts strictly before persistence', () => {
      const invalid = validateSimulationScenarioInput({
        name: '   ',
        scopeType: 'group',
        groupId: '',
        groupName: '',
        category: 'Food Delivery',
        periodPreset: 'current_month',
        baselineSource: 'illustrative_estimate',
        baselineMonthlyMinor: 0,
        reductionPercent: 0,
        goal: {
          id: 'g1',
          title: 'Emergency Fund',
          targetMinor: 1_000_000,
          currentMinor: 0,
          monthlyContributionMinor: 0,
        },
      });
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) {
        expect(invalid.errors.name).toBeDefined();
        expect(invalid.errors.groupId).toBeDefined();
        expect(invalid.errors.baselineMonthlyMinor).toBeDefined();
        expect(invalid.errors.reductionPercent).toBeDefined();
      }

      const valid = validateSimulationScenarioInput({
        name: 'Trim Food Delivery 20%',
        scopeType: 'personal',
        groupId: '',
        groupName: '',
        category: 'Food Delivery',
        periodPreset: 'current_month',
        baselineSource: 'actual_history',
        baselineMonthlyMinor: 1_000_000,
        reductionPercent: 20,
        goal: {
          id: 'g1',
          title: 'Emergency Fund',
          targetMinor: 10_000_000,
          currentMinor: 2_000_000,
          monthlyContributionMinor: 500_000,
        },
      });
      expect(valid.ok).toBe(true);
      if (valid.ok) {
        expect(valid.data.monthlySavingsMinor).toBe(200_000);
        expect(valid.data.annualSavingsMinor).toBe(2_400_000);
        expect(valid.data.revisedMonthlyMinor).toBe(800_000);
      }
    });

    it('compares multiple scenarios and detects overlapping scope/category duplicates', () => {
      const s1: SimulationScenario = {
        id: 'sc-1',
        ownerId: 'u-1',
        name: 'Food -20%',
        scopeType: 'personal',
        groupId: '',
        groupName: '',
        category: 'Food Delivery',
        periodPreset: 'current_month',
        baselineSource: 'actual_history',
        baselineMonthlyMinor: 1_000_000,
        reductionPercent: 20,
        monthlySavingsMinor: 200_000,
        annualSavingsMinor: 2_400_000,
        revisedMonthlyMinor: 800_000,
        currencyCode: 'INR',
        goalId: 'g1',
        goalTitle: 'Emergency Fund',
        goalTargetMinor: 10_000_000,
        goalCurrentMinor: 0,
        goalMonthlyContributionMinor: 500_000,
        createdAt: null,
        updatedAt: null,
      };
      const s2: SimulationScenario = {
        ...s1,
        id: 'sc-2',
        name: 'Dining -30%',
        category: 'Dining & Cafes',
        baselineMonthlyMinor: 1_000_000,
        reductionPercent: 30,
        monthlySavingsMinor: 300_000,
        annualSavingsMinor: 3_600_000,
        revisedMonthlyMinor: 700_000,
      };

      const distinctCmp = compareSimulationScenarios([s1, s2]);
      expect(distinctCmp.highestAnnualSavingsId).toBe('sc-2');
      expect(distinctCmp.combinedMonthlySavingsMinor).toBe(500_000);
      expect(distinctCmp.combinedAnnualSavingsMinor).toBe(6_000_000);
      expect(distinctCmp.hasDuplicateCategoryScopeWarning).toBe(false);

      const overlapCmp = compareSimulationScenarios([
        s1,
        { ...s1, id: 'sc-3', name: 'Food -35%', reductionPercent: 35, monthlySavingsMinor: 350_000, annualSavingsMinor: 4_200_000, revisedMonthlyMinor: 650_000 },
      ]);
      expect(overlapCmp.highestAnnualSavingsId).toBe('sc-3');
      expect(overlapCmp.hasDuplicateCategoryScopeWarning).toBe(true);
    });
  });
});
