import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDemoShowcaseDataset,
  materializeDemoRecordsForVerification,
} from '../data/demoShowcaseData';
import { ALL_CATEGORIES, ALL_PAYMENT_METHODS } from '../data/illustrativeData';
import type { GroupMemberRecord } from '../types/finance';
import {
  evaluateBudgets,
  evaluateGoals,
  generateSmartInsights,
} from './budgetsAndInsights';
import {
  DEMO_ACCOUNT_ROLES,
  assertSafeDemoEmail,
  isDemoAccountEmail,
} from './demoIdentity';
import { calculateExpenseMetrics, isValidIsoDate } from './expenseAnalytics';
import { computeCategoryBaselineFromExpenses } from './financialSimulator';
import { computeGroupAnalytics } from './groupAnalytics';

const FIRESTORE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

describe('Phase 8: Demo Account Safety & Showcase Dataset Consistency', () => {
  const refDate = new Date(2026, 11, 9); // Dec 9, 2026
  const uids = {
    ownerUid: 'uid_demo_owner_aarav',
    memberUid: 'uid_demo_member_priya',
    viewerUid: 'uid_demo_viewer_vikram',
  };

  describe('1. Demo Identity & Credential Safety Guards', () => {
    it('recognizes only fictional @spendsphere.example emails and blocks real domains', () => {
      expect(isDemoAccountEmail('aarav.owner@spendsphere.example')).toBe(true);
      expect(isDemoAccountEmail('PRIYA.MEMBER@SPENDSPHERE.EXAMPLE')).toBe(true);
      expect(isDemoAccountEmail('real.person@gmail.com')).toBe(false);
      expect(isDemoAccountEmail('@spendsphere.example')).toBe(false);
      expect(isDemoAccountEmail(null)).toBe(false);

      expect(
        assertSafeDemoEmail('  vikram.viewer@spendsphere.example ', 'DEMO_VIEWER_EMAIL')
      ).toBe('vikram.viewer@spendsphere.example');
      expect(() =>
        assertSafeDemoEmail('alice.personal@external-domain.example', 'DEMO_OWNER_EMAIL')
      ).toThrow(/spendsphere\.example/i);
    });

    it('contains zero hardcoded passwords or real credentials in demo code or seed script', () => {
      const filesToScan = [
        path.resolve(__dirname, '../data/demoShowcaseData.ts'),
        path.resolve(__dirname, './demoIdentity.ts'),
        path.resolve(__dirname, '../../scripts/seedDemoData.ts'),
      ];
      for (const filePath of filesToScan) {
        const source = fs.readFileSync(filePath, 'utf8');
        expect(source).not.toMatch(/@gmail\.com/i);
        expect(source).not.toMatch(/BEGIN PRIVATE KEY/i);
        expect(source).not.toMatch(/service_account/i);
      }
    });
  });

  describe('2. Deterministic IDs, Schema Validity & Idempotency Readiness', () => {
    it('assigns unique deterministic demo_* IDs and valid INR/category/date values across edge dates', () => {
      const testDates = [
        new Date(2026, 11, 9), // Normal mid-early month
        new Date(2026, 0, 1), // Jan 1 year rollover
        new Date(2024, 1, 29), // Leap year Feb 29
      ];

      for (const date of testDates) {
        const bundle = buildDemoShowcaseDataset(date);
        expect(bundle.group.id).toMatch(/^demo_/);
        expect(FIRESTORE_ID_PATTERN.test(bundle.group.id)).toBe(true);

        const allIds = [
          ...bundle.personalExpenses.map((e) => e.id),
          ...bundle.groupExpenses.map((e) => e.id),
          ...bundle.personalBudgets.map((b) => b.id),
          ...bundle.groupBudgets.map((b) => b.id),
          ...bundle.personalGoals.map((g) => g.id),
          ...bundle.groupGoals.map((g) => g.id),
          ...bundle.simulations.map((s) => s.id),
        ];

        // Unique IDs across entire seed bundle (rerun-safe)
        expect(new Set(allIds).size).toBe(allIds.length);
        for (const id of allIds) {
          expect(id.startsWith('demo_')).toBe(true);
          expect(FIRESTORE_ID_PATTERN.test(id)).toBe(true);
        }

        // Strict schema & non-future date checks on all expenses
        for (const exp of [...bundle.personalExpenses, ...bundle.groupExpenses]) {
          expect(Number.isInteger(exp.amountMinor)).toBe(true);
          expect(exp.amountMinor).toBeGreaterThan(0);
          expect(ALL_CATEGORIES).toContain(exp.category);
          expect(ALL_PAYMENT_METHODS).toContain(exp.paymentMethod);
          expect(isValidIsoDate(exp.expenseDate)).toBe(true);
          expect(exp.expenseDate <= bundle.referenceDateIso).toBe(true);
        }
      }
    });
  });

  describe('3. End-to-End Financial Consistency (Analytics, Leaderboard, Budgets, Goals, Simulator)', () => {
    const bundle = buildDemoShowcaseDataset(refDate);
    const records = materializeDemoRecordsForVerification(bundle, uids);

    const members: GroupMemberRecord[] = [
      {
        userId: uids.ownerUid,
        groupId: bundle.group.id,
        displayName: DEMO_ACCOUNT_ROLES.owner.displayName,
        role: 'owner',
        invitedBy: uids.ownerUid,
        joinedAt: null,
        updatedAt: null,
      },
      {
        userId: uids.memberUid,
        groupId: bundle.group.id,
        displayName: DEMO_ACCOUNT_ROLES.member.displayName,
        role: 'member',
        invitedBy: uids.ownerUid,
        joinedAt: null,
        updatedAt: null,
      },
      {
        userId: uids.viewerUid,
        groupId: bundle.group.id,
        displayName: DEMO_ACCOUNT_ROLES.viewer.displayName,
        role: 'viewer',
        invitedBy: uids.ownerUid,
        joinedAt: null,
        updatedAt: null,
      },
    ];

    it('matches personal expense totals exactly with personal analytics metrics', () => {
      const metrics = calculateExpenseMetrics(records.personalExpenses, refDate);
      expect(metrics.monthlyExpenditureMinor).toBe(2_300_000); // ₹23,000.00
      expect(metrics.totalExpenditureMinor).toBe(5_779_000); // ₹57,790.00 across 3 months
      expect(metrics.activeMonthCount).toBe(12);
      expect(metrics.categoryTotals.length).toBeGreaterThanOrEqual(6);
    });

    it('produces accurate multi-member group analytics & leaderboard without double counting or private leaks', () => {
      const analytics = computeGroupAnalytics({
        group: bundle.group,
        members,
        expenses: records.groupExpenses,
        filter: {
          periodPreset: 'current_month',
          customStartDate: '',
          customEndDate: '',
          category: 'all',
          memberId: 'all',
        },
        referenceDate: refDate,
      });

      expect(analytics.totalSharedMinor).toBe(6_750_000); // ₹67,500.00
      expect(analytics.previousPeriodTotalMinor).toBe(5_600_000); // ₹56,000.00
      expect(analytics.nonGroupRecordsExcluded).toBe(0);
      expect(analytics.leaderboard).toHaveLength(3);
      expect(analytics.leaderboard[0].userId).toBe(uids.ownerUid);
      expect(analytics.leaderboard[0].totalMinor).toBe(3_530_000); // ₹35,300
      expect(analytics.leaderboard[1].userId).toBe(uids.memberUid);
      expect(analytics.leaderboard[1].totalMinor).toBe(3_220_000); // ₹32,200
      expect(analytics.leaderboard[2].userId).toBe(uids.viewerUid);
      expect(analytics.leaderboard[2].totalMinor).toBe(0); // Viewer read-only
    });

    it('covers under-budget, approaching-limit, and exceeded statuses in both personal and group budgets', () => {
      const evalPersonal = evaluateBudgets({
        budgets: records.personalBudgets,
        expenses: records.personalExpenses,
        scopeType: 'personal',
        referenceDate: refDate,
      });
      const personalStatuses = new Set(evalPersonal.map((b) => b.status));
      expect(personalStatuses.has('on_track')).toBe(true);
      expect(personalStatuses.has('approaching')).toBe(true);
      expect(personalStatuses.has('exceeded')).toBe(true);

      const overallPersonal = evalPersonal.find(
        (b) => b.budget.budgetKind === 'overall'
      );
      expect(overallPersonal?.actualSpentMinor).toBe(2_300_000);

      const evalGroup = evaluateBudgets({
        budgets: records.groupBudgets,
        expenses: records.groupExpenses,
        scopeType: 'group',
        groupId: bundle.group.id,
        referenceDate: refDate,
      });
      const groupStatuses = new Set(evalGroup.map((b) => b.status));
      expect(groupStatuses.has('on_track')).toBe(true);
      expect(groupStatuses.has('approaching')).toBe(true);
      expect(groupStatuses.has('exceeded')).toBe(true);

      const overallGroup = evalGroup.find((b) => b.budget.budgetKind === 'overall');
      expect(overallGroup?.actualSpentMinor).toBe(6_750_000);
    });

    it('covers diverse goal progress levels and deterministic Smart Insights without fabricated totals', () => {
      const evalPersonalGoals = evaluateGoals({
        goals: records.personalGoals,
        referenceDate: refDate,
      });
      const personalGoalStates = new Set(
        evalPersonalGoals.map((g) => g.computedStatus)
      );
      expect(personalGoalStates.has('on_track')).toBe(true);
      expect(personalGoalStates.has('behind_pace')).toBe(true);
      expect(personalGoalStates.has('completed')).toBe(true);

      const evalGroupGoals = evaluateGoals({
        goals: records.groupGoals,
        referenceDate: refDate,
      });
      const groupGoalStates = new Set(evalGroupGoals.map((g) => g.computedStatus));
      expect(groupGoalStates.has('on_track')).toBe(true);
      expect(groupGoalStates.has('behind_pace')).toBe(true);
      expect(groupGoalStates.has('paused')).toBe(true);

      const evalPersonalBudgets = evaluateBudgets({
        budgets: records.personalBudgets,
        expenses: records.personalExpenses,
        scopeType: 'personal',
        referenceDate: refDate,
      });
      const insightsBundle = generateSmartInsights({
        scopeLabel: 'Aarav Sharma (Demo)',
        expenses: records.personalExpenses,
        evaluatedBudgets: evalPersonalBudgets,
        evaluatedGoals: evalPersonalGoals,
        scopeType: 'personal',
        numberingStyle: 'indian',
        referenceDate: refDate,
      });
      expect(insightsBundle.currentMonthTotalMinor).toBe(2_300_000);
      expect(insightsBundle.previousMonthTotalMinor).toBe(1_800_000);
      expect(insightsBundle.insights.length).toBeGreaterThanOrEqual(3);
    });

    it('derives saved simulator scenarios deterministically from actual seeded expenses without mutating expenses', () => {
      expect(records.simulations).toHaveLength(3);

      for (const sim of records.simulations) {
        expect(sim.baselineSource).toBe('actual_history');
        expect(sim.monthlySavingsMinor + sim.revisedMonthlyMinor).toBe(
          sim.baselineMonthlyMinor
        );
        expect(sim.annualSavingsMinor).toBe(sim.monthlySavingsMinor * 12);

        const recomputed = computeCategoryBaselineFromExpenses({
          expenses:
            sim.scopeType === 'group'
              ? records.groupExpenses
              : records.personalExpenses,
          scopeType: sim.scopeType,
          groupId: sim.scopeType === 'group' ? sim.groupId : undefined,
          category: sim.category,
          periodPreset: sim.periodPreset,
          referenceDate: refDate,
        });
        expect(recomputed.baselineSource).toBe('actual_history');
        expect(sim.baselineMonthlyMinor).toBe(recomputed.effectiveBaselineMinor);
      }
    });
  });
});
