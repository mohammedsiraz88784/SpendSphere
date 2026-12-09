import { ALL_CATEGORIES, FINANCIAL_GOALS } from '../data/illustrativeData';
import type {
  ExpenseCategory,
  PersonalExpense,
  SharedGroupExpense,
  SimulationBaselineSource,
  SimulationGoalConfig,
  SimulationPeriodPreset,
  SimulationScenario,
  SimulationScopeType,
} from '../types/finance';
import { isValidIsoDate } from './expenseAnalytics';
import { getCalendarMonthWindow } from './groupAnalytics';

export const SIMULATION_CONSTRAINTS = {
  nameMinLength: 1,
  nameMaxLength: 80,
  groupNameMaxLength: 80,
  goalTitleMinLength: 1,
  goalTitleMaxLength: 80,
  notesMaxLength: 200,
  minReductionPercent: 1,
  maxReductionPercent: 100,
  maxBaselineMinor: 1_000_000_000, // ₹1,00,00,000.00
  maxGoalTargetMinor: 10_000_000_000, // ₹10,00,00,000.00
} as const;

/**
 * Illustrative monthly category baselines in exact integer paise (INR),
 * used ONLY when a user has insufficient historical expense records for the
 * selected scope, category, and period.
 */
export const ILLUSTRATIVE_CATEGORY_MONTHLY_MINOR: Record<ExpenseCategory, number> = {
  'Food Delivery': 1_000_000, // ₹10,000.00
  'Groceries & Kirana': 1_500_000, // ₹15,000.00
  'Dining & Cafes': 500_000, // ₹5,000.00
  'Utilities & Bills': 850_000, // ₹8,500.00
  'Commute & Fuel': 650_000, // ₹6,500.00
  Healthcare: 400_000, // ₹4,000.00
  'Household & Help': 1_200_000, // ₹12,000.00
  'Shopping & Lifestyle': 750_000, // ₹7,500.00
  'Subscriptions & OTT': 250_000, // ₹2,500.00
  'Travel & Outings': 900_000, // ₹9,000.00
};

export const PRESET_SIMULATION_GOALS: SimulationGoalConfig[] = FINANCIAL_GOALS.map(
  (goal) => ({
    id: goal.id,
    title: goal.title,
    targetMinor: Math.round(goal.targetAmount * 100),
    currentMinor: Math.round(goal.currentAmount * 100),
    monthlyContributionMinor: Math.round(goal.monthlyContribution * 100),
  })
);

export interface HistoricalPeriodWindow {
  preset: SimulationPeriodPreset;
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  monthsCount: number;
  label: string;
  shortLabel: string;
}

export const HISTORICAL_PERIOD_OPTIONS: ReadonlyArray<{
  id: SimulationPeriodPreset;
  label: string;
  shortLabel: string;
}> = [
  { id: 'current_month', label: 'Current Month', shortLabel: 'Current month' },
  { id: 'previous_month', label: 'Previous Month', shortLabel: 'Previous month' },
  { id: 'last_3_months', label: 'Last 3 Months Avg', shortLabel: '3-month avg' },
  { id: 'last_6_months', label: 'Last 6 Months Avg', shortLabel: '6-month avg' },
];

export function resolveHistoricalPeriodWindow(
  preset: SimulationPeriodPreset,
  referenceDate: Date = new Date()
): HistoricalPeriodWindow {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth();

  if (preset === 'current_month') {
    const win = getCalendarMonthWindow(refYear, refMonth);
    return {
      preset,
      startDate: win.startDate,
      endDate: win.endDate,
      monthsCount: 1,
      label: win.label,
      shortLabel: win.shortLabel,
    };
  }

  if (preset === 'previous_month') {
    const win = getCalendarMonthWindow(refYear, refMonth - 1);
    return {
      preset,
      startDate: win.startDate,
      endDate: win.endDate,
      monthsCount: 1,
      label: win.label,
      shortLabel: win.shortLabel,
    };
  }

  const monthsCount = preset === 'last_3_months' ? 3 : 6;
  const startWin = getCalendarMonthWindow(refYear, refMonth - (monthsCount - 1));
  const endWin = getCalendarMonthWindow(refYear, refMonth);

  return {
    preset,
    startDate: startWin.startDate,
    endDate: endWin.endDate,
    monthsCount,
    label: `${startWin.shortLabel} – ${endWin.shortLabel} (${monthsCount}-month avg)`,
    shortLabel: `${monthsCount}-month avg`,
  };
}

/**
 * Deterministic half-up integer division for positive integers:
 * returns round(numerator / denominator) without floating-point inaccuracy.
 */
export function roundHalfUpDiv(numerator: number, denominator: number): number {
  if (denominator <= 0 || numerator <= 0) return 0;
  return Math.floor((numerator * 2 + denominator) / (2 * denominator));
}

export interface CategoryHistoricalBaseline {
  category: ExpenseCategory;
  periodWindow: HistoricalPeriodWindow;
  periodTotalMinor: number;
  historicalMonthlyAverageMinor: number;
  illustrativeFallbackMinor: number;
  effectiveBaselineMinor: number;
  baselineSource: 'actual_history' | 'illustrative_estimate';
  expenseCount: number;
  monthsWithData: number;
  hasSufficientData: boolean;
  isIllustrativeFallback: boolean;
  sufficiencyMessage: string;
}

type SimulatableExpense = PersonalExpense | SharedGroupExpense;

function isAuthorizedScopedExpense(
  record: SimulatableExpense,
  scopeType: SimulationScopeType,
  expectedGroupId?: string
): boolean {
  if (
    !record ||
    typeof record.id !== 'string' ||
    record.id.trim() === '' ||
    record.currencyCode !== 'INR' ||
    !Number.isInteger(record.amountMinor) ||
    record.amountMinor <= 0 ||
    !isValidIsoDate(record.expenseDate)
  ) {
    return false;
  }

  if (scopeType === 'group') {
    const shared = record as Partial<SharedGroupExpense>;
    return (
      shared.visibility === 'group_shared' &&
      typeof expectedGroupId === 'string' &&
      expectedGroupId.length > 0 &&
      shared.groupId === expectedGroupId
    );
  }

  // Personal scope strictly excludes group_shared expenses
  return record.visibility === 'private' || record.visibility === 'household_ready';
}

/**
 * Computes a category's monthly historical baseline in exact integer paise
 * from deduplicated, scope-verified expense records. Falls back transparently
 * to an illustrative estimate when no historical records exist.
 */
export function computeCategoryBaselineFromExpenses(params: {
  expenses: readonly SimulatableExpense[];
  scopeType: SimulationScopeType;
  groupId?: string;
  category: ExpenseCategory;
  periodPreset: SimulationPeriodPreset;
  referenceDate?: Date;
}): CategoryHistoricalBaseline {
  const {
    expenses,
    scopeType,
    groupId,
    category,
    periodPreset,
    referenceDate = new Date(),
  } = params;

  const periodWindow = resolveHistoricalPeriodWindow(periodPreset, referenceDate);
  const illustrativeFallbackMinor =
    ILLUSTRATIVE_CATEGORY_MONTHLY_MINOR[category] ?? 500_000;

  const seenIds = new Set<string>();
  const monthsSeen = new Set<string>();
  let periodTotalMinor = 0;
  let expenseCount = 0;

  for (const item of expenses) {
    if (!isAuthorizedScopedExpense(item, scopeType, groupId)) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);

    if (item.category !== category) continue;
    if (
      item.expenseDate < periodWindow.startDate ||
      item.expenseDate > periodWindow.endDate
    ) {
      continue;
    }

    periodTotalMinor += item.amountMinor;
    expenseCount += 1;
    monthsSeen.add(item.expenseDate.slice(0, 7));
  }

  const monthsWithData = monthsSeen.size;
  const historicalMonthlyAverageMinor =
    expenseCount > 0
      ? roundHalfUpDiv(periodTotalMinor, periodWindow.monthsCount)
      : 0;

  const isIllustrativeFallback = expenseCount === 0;
  const hasSufficientData =
    expenseCount > 0 &&
    (periodWindow.monthsCount === 1 || monthsWithData >= 2);

  const effectiveBaselineMinor = isIllustrativeFallback
    ? illustrativeFallbackMinor
    : historicalMonthlyAverageMinor;

  let sufficiencyMessage: string;
  if (isIllustrativeFallback) {
    sufficiencyMessage = `No recorded ${
      scopeType === 'group' ? 'shared group' : 'personal'
    } expenses in ${category} for ${
      periodWindow.label
    }. Showing an illustrative estimate—log actual expenses or enter a custom baseline to refine.`;
  } else if (!hasSufficientData) {
    sufficiencyMessage = `Limited history: only ${monthsWithData} of ${periodWindow.monthsCount} months has recorded ${category} spending (${expenseCount} ${
      expenseCount === 1 ? 'entry' : 'entries'
    }). Averaged across ${periodWindow.monthsCount} months; treat as an indicative estimate.`;
  } else {
    sufficiencyMessage = `Calculated from ${expenseCount} recorded ${
      expenseCount === 1 ? 'expense' : 'expenses'
    } across ${monthsWithData} ${
      monthsWithData === 1 ? 'month' : 'months'
    } (${periodWindow.label}).`;
  }

  return {
    category,
    periodWindow,
    periodTotalMinor,
    historicalMonthlyAverageMinor,
    illustrativeFallbackMinor,
    effectiveBaselineMinor,
    baselineSource: isIllustrativeFallback
      ? 'illustrative_estimate'
      : 'actual_history',
    expenseCount,
    monthsWithData,
    hasSufficientData,
    isIllustrativeFallback,
    sufficiencyMessage,
  };
}

export function computeAllCategoryBaselines(params: {
  expenses: readonly SimulatableExpense[];
  scopeType: SimulationScopeType;
  groupId?: string;
  periodPreset: SimulationPeriodPreset;
  referenceDate?: Date;
}): CategoryHistoricalBaseline[] {
  return ALL_CATEGORIES.map((category) =>
    computeCategoryBaselineFromExpenses({
      ...params,
      category,
    })
  );
}

// ------------------------------------------------------------------
// Core Deterministic Financial Impact Math (Exact Integer Paise)
// ------------------------------------------------------------------

export interface FinancialImpactResult {
  baselineMonthlyMinor: number;
  reductionPercent: number;
  monthlySavingsMinor: number;
  annualSavingsMinor: number;
  revisedMonthlyMinor: number;
  annualBaselineMinor: number;
  revisedAnnualMinor: number;
  threeYearSavingsMinor: number;
  fiveYearSavingsMinor: number;
  realizedReductionPercent: number;
}

/**
 * Deterministic financial impact calculation using exact integer paise
 * with half-up rounding to the nearest paise:
 *
 *   monthlySavingsMinor = floor((baselineMonthlyMinor * reductionPercent + 50) / 100)
 *   revisedMonthlyMinor = baselineMonthlyMinor - monthlySavingsMinor
 *   annualSavingsMinor  = monthlySavingsMinor * 12
 *
 * Conservation invariant:
 *   monthlySavingsMinor + revisedMonthlyMinor === baselineMonthlyMinor
 */
export function calculateFinancialImpact(
  baselineMonthlyMinor: number,
  reductionPercent: number
): FinancialImpactResult {
  const safeBaseline =
    Number.isFinite(baselineMonthlyMinor) && baselineMonthlyMinor > 0
      ? Math.trunc(baselineMonthlyMinor)
      : 0;
  const safePct = Number.isFinite(reductionPercent)
    ? Math.min(100, Math.max(0, Math.round(reductionPercent)))
    : 0;

  // Integer half-up rounding to nearest paise (no floating-point division drift)
  const monthlySavingsMinor = Math.floor((safeBaseline * safePct + 50) / 100);
  const revisedMonthlyMinor = Math.max(0, safeBaseline - monthlySavingsMinor);
  const annualBaselineMinor = safeBaseline * 12;
  const annualSavingsMinor = monthlySavingsMinor * 12;
  const revisedAnnualMinor = revisedMonthlyMinor * 12;
  const threeYearSavingsMinor = monthlySavingsMinor * 36;
  const fiveYearSavingsMinor = monthlySavingsMinor * 60;
  const realizedReductionPercent =
    safeBaseline > 0
      ? Math.round((monthlySavingsMinor / safeBaseline) * 1000) / 10
      : 0;

  return {
    baselineMonthlyMinor: safeBaseline,
    reductionPercent: safePct,
    monthlySavingsMinor,
    annualSavingsMinor,
    revisedMonthlyMinor,
    annualBaselineMinor,
    revisedAnnualMinor,
    threeYearSavingsMinor,
    fiveYearSavingsMinor,
    realizedReductionPercent,
  };
}

// ------------------------------------------------------------------
// Deterministic Savings Goal Allocation Impact
// ------------------------------------------------------------------

export interface GoalImpactResult {
  goal: SimulationGoalConfig;
  remainingMinor: number;
  isAlreadyFunded: boolean;
  annualContributionMinor: number;
  annualCoveragePercent: number; // % of remaining goal covered by 12 months of hypothetical savings
  monthsWithoutSimulation: number | null;
  monthsWithSimulation: number | null;
  monthsSaved: number;
  monthsFromSavingsAlone: number | null;
  newMonthlyContributionMinor: number;
}

export function calculateGoalContributionImpact(
  monthlySavingsMinor: number,
  goal: SimulationGoalConfig
): GoalImpactResult {
  const safeSavings = Math.max(0, Math.trunc(monthlySavingsMinor));
  const safeTarget = Math.max(0, Math.trunc(goal.targetMinor));
  const safeCurrent = Math.max(0, Math.trunc(goal.currentMinor));
  const safeContrib = Math.max(0, Math.trunc(goal.monthlyContributionMinor));

  const remainingMinor = Math.max(0, safeTarget - safeCurrent);
  const isAlreadyFunded = remainingMinor === 0;
  const annualContributionMinor = safeSavings * 12;
  const newMonthlyContributionMinor = safeContrib + safeSavings;

  const annualCoveragePercent = isAlreadyFunded
    ? 100
    : remainingMinor > 0
    ? Math.min(100, Math.round((annualContributionMinor / remainingMinor) * 100))
    : 0;

  const monthsWithoutSimulation = isAlreadyFunded
    ? 0
    : safeContrib > 0
    ? Math.ceil(remainingMinor / safeContrib)
    : null;

  const monthsWithSimulation = isAlreadyFunded
    ? 0
    : newMonthlyContributionMinor > 0
    ? Math.ceil(remainingMinor / newMonthlyContributionMinor)
    : null;

  const monthsSaved =
    monthsWithoutSimulation !== null && monthsWithSimulation !== null
      ? Math.max(0, monthsWithoutSimulation - monthsWithSimulation)
      : 0;

  const monthsFromSavingsAlone = isAlreadyFunded
    ? 0
    : safeSavings > 0
    ? Math.ceil(remainingMinor / safeSavings)
    : null;

  return {
    goal: {
      ...goal,
      targetMinor: safeTarget,
      currentMinor: safeCurrent,
      monthlyContributionMinor: safeContrib,
    },
    remainingMinor,
    isAlreadyFunded,
    annualContributionMinor,
    annualCoveragePercent,
    monthsWithoutSimulation,
    monthsWithSimulation,
    monthsSaved,
    monthsFromSavingsAlone,
    newMonthlyContributionMinor,
  };
}

// ------------------------------------------------------------------
// Scenario Validation (Synced with firebase-blueprint.json & firestore.rules)
// ------------------------------------------------------------------

export interface SimulationScenarioInput {
  name: string;
  scopeType: SimulationScopeType;
  groupId: string;
  groupName: string;
  category: ExpenseCategory;
  periodPreset: SimulationPeriodPreset;
  baselineSource: SimulationBaselineSource;
  baselineMonthlyMinor: number;
  reductionPercent: number;
  goal: SimulationGoalConfig;
  notes?: string;
}

export interface ValidatedSimulationScenarioPayload {
  name: string;
  scopeType: SimulationScopeType;
  groupId: string;
  groupName: string;
  category: ExpenseCategory;
  periodPreset: SimulationPeriodPreset;
  baselineSource: SimulationBaselineSource;
  baselineMonthlyMinor: number;
  reductionPercent: number;
  monthlySavingsMinor: number;
  annualSavingsMinor: number;
  revisedMonthlyMinor: number;
  currencyCode: 'INR';
  goalId: string;
  goalTitle: string;
  goalTargetMinor: number;
  goalCurrentMinor: number;
  goalMonthlyContributionMinor: number;
  notes: string;
}

export type ScenarioValidationResult =
  | { ok: true; data: ValidatedSimulationScenarioPayload }
  | { ok: false; errors: Record<string, string> };

export function validateSimulationScenarioInput(
  input: SimulationScenarioInput
): ScenarioValidationResult {
  const errors: Record<string, string> = {};

  const trimmedName = input.name.trim();
  if (trimmedName.length < SIMULATION_CONSTRAINTS.nameMinLength) {
    errors.name = 'Scenario name is required.';
  } else if (trimmedName.length > SIMULATION_CONSTRAINTS.nameMaxLength) {
    errors.name = `Scenario name must be ${SIMULATION_CONSTRAINTS.nameMaxLength} characters or fewer.`;
  }

  if (input.scopeType === 'group' && input.groupId.trim() === '') {
    errors.groupId = 'Select a group to save a group scenario.';
  }

  if (!ALL_CATEGORIES.includes(input.category)) {
    errors.category = 'Select a valid spending category.';
  }

  const baselineMinor = Math.trunc(input.baselineMonthlyMinor);
  if (
    !Number.isInteger(baselineMinor) ||
    baselineMinor <= 0 ||
    baselineMinor > SIMULATION_CONSTRAINTS.maxBaselineMinor
  ) {
    errors.baselineMonthlyMinor =
      'Monthly baseline must be greater than ₹0 and within valid INR bounds.';
  }

  const reductionPct = Math.round(input.reductionPercent);
  if (
    !Number.isInteger(reductionPct) ||
    reductionPct < SIMULATION_CONSTRAINTS.minReductionPercent ||
    reductionPct > SIMULATION_CONSTRAINTS.maxReductionPercent
  ) {
    errors.reductionPercent = 'Reduction percentage must be between 1% and 100%.';
  }

  const trimmedGoalTitle = input.goal.title.trim();
  if (trimmedGoalTitle.length < SIMULATION_CONSTRAINTS.goalTitleMinLength) {
    errors.goalTitle = 'Select or enter a financial goal name.';
  } else if (trimmedGoalTitle.length > SIMULATION_CONSTRAINTS.goalTitleMaxLength) {
    errors.goalTitle = `Goal title must be ${SIMULATION_CONSTRAINTS.goalTitleMaxLength} characters or fewer.`;
  }

  const goalTargetMinor = Math.trunc(input.goal.targetMinor);
  const goalCurrentMinor = Math.max(0, Math.trunc(input.goal.currentMinor));
  const goalMonthlyContributionMinor = Math.max(
    0,
    Math.trunc(input.goal.monthlyContributionMinor)
  );

  if (
    !Number.isInteger(goalTargetMinor) ||
    goalTargetMinor <= 0 ||
    goalTargetMinor > SIMULATION_CONSTRAINTS.maxGoalTargetMinor
  ) {
    errors.goalTargetMinor = 'Goal target amount must be greater than ₹0.';
  }

  const trimmedNotes = (input.notes ?? '').trim();
  if (trimmedNotes.length > SIMULATION_CONSTRAINTS.notesMaxLength) {
    errors.notes = `Notes must be ${SIMULATION_CONSTRAINTS.notesMaxLength} characters or fewer.`;
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const impact = calculateFinancialImpact(baselineMinor, reductionPct);

  return {
    ok: true,
    data: {
      name: trimmedName,
      scopeType: input.scopeType,
      groupId: input.scopeType === 'group' ? input.groupId.trim() : '',
      groupName:
        input.scopeType === 'group'
          ? input.groupName.trim().slice(0, SIMULATION_CONSTRAINTS.groupNameMaxLength)
          : '',
      category: input.category,
      periodPreset: input.periodPreset,
      baselineSource: input.baselineSource,
      baselineMonthlyMinor: impact.baselineMonthlyMinor,
      reductionPercent: impact.reductionPercent,
      monthlySavingsMinor: impact.monthlySavingsMinor,
      annualSavingsMinor: impact.annualSavingsMinor,
      revisedMonthlyMinor: impact.revisedMonthlyMinor,
      currencyCode: 'INR',
      goalId: input.goal.id.trim().slice(0, 80) || 'custom',
      goalTitle: trimmedGoalTitle,
      goalTargetMinor,
      goalCurrentMinor,
      goalMonthlyContributionMinor,
      notes: trimmedNotes,
    },
  };
}

// ------------------------------------------------------------------
// Multi-Scenario Comparison Engine
// ------------------------------------------------------------------

export interface ScenarioComparisonRow {
  scenario: SimulationScenario;
  goalImpact: GoalImpactResult;
  isHighestAnnualSavings: boolean;
}

export interface ScenarioComparisonSummary {
  rows: ScenarioComparisonRow[];
  highestAnnualSavingsId: string | null;
  highestAnnualSavingsMinor: number;
  combinedMonthlySavingsMinor: number;
  combinedAnnualSavingsMinor: number;
  hasDuplicateCategoryScopeWarning: boolean;
}

/**
 * Compares multiple scenarios side-by-side deterministically.
 * Flags if two compared scenarios target the exact same scope + category
 * so users do not naively add overlapping reductions together.
 */
export function compareSimulationScenarios(
  scenarios: readonly SimulationScenario[]
): ScenarioComparisonSummary {
  if (scenarios.length === 0) {
    return {
      rows: [],
      highestAnnualSavingsId: null,
      highestAnnualSavingsMinor: 0,
      combinedMonthlySavingsMinor: 0,
      combinedAnnualSavingsMinor: 0,
      hasDuplicateCategoryScopeWarning: false,
    };
  }

  let highestAnnualSavingsId: string | null = null;
  let highestAnnualSavingsMinor = -1;
  let combinedMonthlySavingsMinor = 0;
  let combinedAnnualSavingsMinor = 0;

  const scopeCategoryKeys = new Set<string>();
  let hasDuplicateCategoryScopeWarning = false;

  for (const s of scenarios) {
    if (s.annualSavingsMinor > highestAnnualSavingsMinor) {
      highestAnnualSavingsMinor = s.annualSavingsMinor;
      highestAnnualSavingsId = s.id;
    }
    combinedMonthlySavingsMinor += s.monthlySavingsMinor;
    combinedAnnualSavingsMinor += s.annualSavingsMinor;

    const key = `${s.scopeType}:${s.groupId}:${s.category}`;
    if (scopeCategoryKeys.has(key)) {
      hasDuplicateCategoryScopeWarning = true;
    }
    scopeCategoryKeys.add(key);
  }

  const rows: ScenarioComparisonRow[] = scenarios.map((scenario) => ({
    scenario,
    goalImpact: calculateGoalContributionImpact(scenario.monthlySavingsMinor, {
      id: scenario.goalId,
      title: scenario.goalTitle,
      targetMinor: scenario.goalTargetMinor,
      currentMinor: scenario.goalCurrentMinor,
      monthlyContributionMinor: scenario.goalMonthlyContributionMinor,
    }),
    isHighestAnnualSavings:
      scenario.id === highestAnnualSavingsId && scenario.annualSavingsMinor > 0,
  }));

  return {
    rows,
    highestAnnualSavingsId,
    highestAnnualSavingsMinor: Math.max(0, highestAnnualSavingsMinor),
    combinedMonthlySavingsMinor,
    combinedAnnualSavingsMinor,
    hasDuplicateCategoryScopeWarning,
  };
}
