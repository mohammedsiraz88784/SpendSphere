import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEMO_LOCAL_UIDS,
  createInitialDemoWorkspaceState,
} from '../context/DemoSessionContext';
import { calculateExpenseMetrics } from './expenseAnalytics';
import { computeGroupAnalytics, createDefaultGroupFilters } from './groupAnalytics';
import {
  evaluateBudgets,
  evaluateGoals,
  generateSmartInsights,
} from './budgetsAndInsights';

describe('Isolated Local Demo Session (Phase 8 Continue with Demo Account)', () => {
  const fixedDate = new Date('2026-04-18T10:00:00Z');

  it('initializes a complete, internally consistent Indian household demo workspace', () => {
    const state = createInitialDemoWorkspaceState(fixedDate);

    // Personal expenses
    expect(state.personalExpenses.length).toBeGreaterThanOrEqual(20);
    expect(
      state.personalExpenses.every((e) => e.ownerId === DEMO_LOCAL_UIDS.ownerUid)
    ).toBe(true);
    expect(
      state.personalExpenses.every((e) => e.currencyCode === 'INR' && e.amountMinor > 0)
    ).toBe(true);

    // Group & multi-role members (owner, member, viewer)
    expect(state.memberships).toHaveLength(1);
    const groupId = state.memberships[0].groupId;
    const group = state.groups[groupId];
    expect(group).toBeDefined();
    expect(group.ownerId).toBe(DEMO_LOCAL_UIDS.ownerUid);

    const members = state.membersByGroup[groupId];
    expect(members).toHaveLength(3);
    expect(members.map((m) => m.role).sort()).toEqual(['member', 'owner', 'viewer']);

    // Shared group expenses
    const groupExpenses = state.groupExpensesByGroup[groupId];
    expect(groupExpenses.length).toBeGreaterThanOrEqual(20);
    expect(groupExpenses.every((e) => e.groupId === groupId)).toBe(true);

    // Personal & Group Budgets + Goals + Saved Simulator Scenarios
    expect(state.personalBudgets.length).toBeGreaterThanOrEqual(4);
    expect(state.groupBudgetsByGroup[groupId].length).toBeGreaterThanOrEqual(4);
    expect(state.personalGoals.length).toBeGreaterThanOrEqual(3);
    expect(state.groupGoalsByGroup[groupId].length).toBeGreaterThanOrEqual(3);
    expect(state.simulations.length).toBeGreaterThanOrEqual(3);
  });

  it('produces valid deterministic analytics, budgets, goals, and insights without NaN or errors', () => {
    const state = createInitialDemoWorkspaceState(fixedDate);
    const groupId = state.memberships[0].groupId;
    const group = state.groups[groupId];
    const members = state.membersByGroup[groupId];
    const groupExpenses = state.groupExpensesByGroup[groupId];

    // Personal analytics
    const personalSummary = calculateExpenseMetrics(state.personalExpenses, fixedDate);
    expect(personalSummary.totalExpenditureMinor).toBeGreaterThan(0);
    expect(personalSummary.categoryTotals.length).toBeGreaterThan(0);

    // Group analytics & leaderboard
    const groupSummary = computeGroupAnalytics({
      group,
      members,
      expenses: groupExpenses,
      filter: createDefaultGroupFilters(),
      warningThresholdPercent: state.settings.budgetWarningThreshold,
      numberingStyle: state.settings.numberingStyle,
      referenceDate: fixedDate,
    });
    expect(groupSummary.totalSharedMinor).toBeGreaterThan(0);
    expect(groupSummary.leaderboard.length).toBeGreaterThanOrEqual(2);
    expect(
      groupSummary.leaderboard.every((entry) => Number.isFinite(entry.sharePercent))
    ).toBe(true);

    // Budgets, Goals & Smart Insights
    const evaluatedPersonalBudgets = evaluateBudgets({
      budgets: state.personalBudgets,
      expenses: state.personalExpenses,
      scopeType: 'personal',
      referenceDate: fixedDate,
    });
    const evaluatedPersonalGoals = evaluateGoals({
      goals: state.personalGoals,
      referenceDate: fixedDate,
    });
    const insights = generateSmartInsights({
      scopeLabel: 'Personal',
      scopeType: 'personal',
      expenses: state.personalExpenses,
      evaluatedBudgets: evaluatedPersonalBudgets,
      evaluatedGoals: evaluatedPersonalGoals,
      referenceDate: fixedDate,
    });

    expect(evaluatedPersonalBudgets.length).toBeGreaterThan(0);
    expect(evaluatedPersonalGoals.length).toBeGreaterThan(0);
    expect(insights.insights.length).toBeGreaterThan(0);
  });

  it('guarantees DemoSessionContext has zero Firebase imports or browser storage calls (strictly isolated)', () => {
    const contextPath = path.resolve(
      process.cwd(),
      'src/context/DemoSessionContext.tsx'
    );
    const source = fs.readFileSync(contextPath, 'utf8');
    // Strip comments before checking for runtime storage calls
    const codeOnly = source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');

    expect(codeOnly).not.toMatch(/from\s+['"]firebase\//);
    expect(codeOnly).not.toMatch(/from\s+['"].*firebase\//);
    expect(codeOnly).not.toMatch(/\blocalStorage\b/);
    expect(codeOnly).not.toMatch(/\bsessionStorage\b/);
  });
});
