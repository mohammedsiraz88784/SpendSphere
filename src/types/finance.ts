export type RouteId =
  | 'dashboard'
  | 'transactions'
  | 'family-hub'
  | 'analytics'
  | 'budgets'
  | 'simulator'
  | 'settings';

export type ExpenseScope = 'personal' | 'shared';

export type CurrencyCode = 'INR';

export type ExpenseVisibility = 'private' | 'household_ready' | 'group_shared';

export type GroupRole = 'owner' | 'member' | 'viewer';

export type GroupKind = 'Family Household' | 'Friends Circle';

export type InvitationStatus = 'active' | 'revoked' | 'redeemed';

export type PaymentMethod =
  | 'UPI'
  | 'Credit Card'
  | 'Debit Card'
  | 'NetBanking'
  | 'Auto-Debit'
  | 'Cash';

export type ExpenseCategory =
  | 'Groceries & Kirana'
  | 'Food Delivery'
  | 'Dining & Cafes'
  | 'Utilities & Bills'
  | 'Commute & Fuel'
  | 'Healthcare'
  | 'Household & Help'
  | 'Shopping & Lifestyle'
  | 'Subscriptions & OTT'
  | 'Travel & Outings';

/**
 * Authoritative persistent personal expense model (private to ownerId).
 * Money is stored strictly as integer minor currency units (paise for INR).
 */
export interface PersonalExpense {
  id: string;
  ownerId: string;
  amountMinor: number; // Integer paise (e.g., 125050 = ₹1,250.50). Never a float.
  currencyCode: CurrencyCode;
  category: ExpenseCategory;
  description: string;
  expenseDate: string; // ISO YYYY-MM-DD
  paymentMethod: PaymentMethod;
  merchant?: string;
  visibility: 'private' | 'household_ready';
  createdAt: string | null;
  updatedAt: string | null;
}

/**
 * Persistent shared expense explicitly scoped to a single group (/groups/{groupId}/expenses/{id}).
 */
export interface SharedGroupExpense {
  id: string;
  ownerId: string;
  ownerName: string;
  groupId: string;
  amountMinor: number; // Integer paise
  currencyCode: CurrencyCode;
  category: ExpenseCategory;
  description: string;
  expenseDate: string; // ISO YYYY-MM-DD
  paymentMethod: PaymentMethod;
  merchant?: string;
  visibility: 'group_shared';
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ExpenseGroup {
  id: string;
  name: string;
  kind: GroupKind;
  description?: string;
  currencyCode: CurrencyCode;
  monthlyPoolTargetMinor: number; // Integer paise
  ownerId: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface GroupMemberRecord {
  userId: string;
  groupId: string;
  displayName: string;
  role: GroupRole;
  invitedBy: string;
  inviteToken?: string;
  joinedAt: string | null;
  updatedAt: string | null;
}

export interface UserGroupMembership {
  userId: string;
  groupId: string;
  groupName: string;
  groupKind: GroupKind;
  role: GroupRole;
  joinedAt: string | null;
  updatedAt: string | null;
}

export interface GroupInvitation {
  token: string;
  groupId: string;
  groupName: string;
  groupKind: GroupKind;
  role: 'member' | 'viewer';
  status: InvitationStatus;
  invitedEmailLower: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string; // ISO timestamp
  createdBy: string;
  createdByName: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PersonalExpenseDraft {
  amountMajorInput: string;
  category: ExpenseCategory;
  description: string;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  merchant: string;
  visibility: 'private' | 'household_ready';
}

export interface ExpenseFormSubmitPayload {
  draft: PersonalExpenseDraft;
  targetType: 'private' | 'group';
  selectedGroupId?: string;
}

export type ExpenseSortOption =
  | 'date-desc'
  | 'date-asc'
  | 'amount-desc'
  | 'amount-asc';

export interface ExpenseFilterState {
  searchQuery: string;
  dateFrom: string;
  dateTo: string;
  category: 'all' | ExpenseCategory;
  paymentMethod: 'all' | PaymentMethod;
  minAmountMajor: string;
  maxAmountMajor: string;
  visibility: 'all' | 'private' | 'household_ready';
  sortBy: ExpenseSortOption;
}

/**
 * Phase 1 illustrative transaction model (preserved for Budgets/Simulator previews).
 */
export interface Transaction {
  id: string;
  title: string;
  merchant: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  scope: ExpenseScope;
  paymentMethod: PaymentMethod;
  paidByMemberId: string;
  paidByName: string;
  groupId?: string;
  notes?: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  initials: string;
  role: string;
  avatarTone: string;
  monthlyBudgetShare: number;
}

export interface HouseholdGroup {
  id: string;
  name: string;
  kind: GroupKind;
  location: string;
  monthlyPoolTarget: number;
  settlementCycle: string;
  members: FamilyMember[];
}

export interface BudgetEnvelope {
  id: string;
  category: ExpenseCategory;
  monthlyLimit: number;
  previousMonthSpent: number;
  scope: ExpenseScope;
}

export interface FinancialGoal {
  id: string;
  title: string;
  ownerLabel: string;
  targetAmount: number;
  currentAmount: number;
  monthlyContribution: number;
  targetDateLabel: string;
}

export interface MonthlyTrendPoint {
  month: string;
  personal: number;
  shared: number;
  income: number;
}

export interface SimulatorCategoryBaseline {
  id: string;
  category: ExpenseCategory;
  scope: ExpenseScope;
  currentMonthly: number;
  suggestedMaxReduction: number;
  hint: string;
}

export interface SimulatorPreset {
  id: string;
  name: string;
  summary: string;
  reductions: Record<string, number>;
}

export type NumberingStyle = 'indian' | 'international';

export interface AppSettings {
  displayName: string;
  householdName: string;
  numberingStyle: NumberingStyle;
  cycleStartDay: number;
  defaultScope: ExpenseScope;
  showSharedInDashboard: boolean;
  budgetWarningThreshold: number;
}

export type ViewStatus = 'ready' | 'loading' | 'error';

export type SimulationScopeType = 'personal' | 'group';

export type SimulationPeriodPreset =
  | 'current_month'
  | 'previous_month'
  | 'last_3_months'
  | 'last_6_months';

export type SimulationBaselineSource =
  | 'actual_history'
  | 'illustrative_estimate'
  | 'custom_input';

export interface SimulationGoalConfig {
  id: string;
  title: string;
  targetMinor: number; // Integer paise
  currentMinor: number; // Integer paise
  monthlyContributionMinor: number; // Integer paise
}

/**
 * Persisted hypothetical scenario stored strictly under /users/{uid}/simulations/{id}.
 * Completely isolated from real expense records.
 */
export interface SimulationScenario {
  id: string;
  ownerId: string;
  name: string;
  scopeType: SimulationScopeType;
  groupId: string; // '' when personal
  groupName: string; // '' when personal
  category: ExpenseCategory;
  periodPreset: SimulationPeriodPreset;
  baselineSource: SimulationBaselineSource;
  baselineMonthlyMinor: number; // Integer paise
  reductionPercent: number; // Integer 1..100
  monthlySavingsMinor: number; // Integer paise
  annualSavingsMinor: number; // Integer paise
  revisedMonthlyMinor: number; // Integer paise
  currencyCode: CurrencyCode;
  goalId: string;
  goalTitle: string;
  goalTargetMinor: number;
  goalCurrentMinor: number;
  goalMonthlyContributionMinor: number;
  notes?: string;
  createdAt: string | null;
  updatedAt: string | null;
}

// ------------------------------------------------------------------
// Phase 6: Budgets, Savings Goals, Smart Insights & AI Explanations
// ------------------------------------------------------------------

export type BudgetKind = 'overall' | 'category';

export type BudgetStatus = 'on_track' | 'approaching' | 'exceeded';

export type BudgetScopeType = 'personal' | 'group';

export interface PersistentBudget {
  id: string;
  scopeType: BudgetScopeType;
  ownerId: string; // User UID for personal budgets, or creator UID for group budgets
  groupId: string; // '' for personal budgets
  budgetKind: BudgetKind;
  category: '' | ExpenseCategory;
  limitMinor: number; // Integer paise (> 0)
  currencyCode: CurrencyCode;
  warningThresholdPercent: number; // Integer 50..100
  notes?: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface BudgetFormDraft {
  budgetKind: BudgetKind;
  category: '' | ExpenseCategory;
  limitMajorInput: string;
  warningThresholdPercent: number;
  notes: string;
}

export interface EvaluatedBudget {
  budget: PersistentBudget;
  actualSpentMinor: number;
  remainingMinor: number; // >= 0 when under/at budget, 0 when exceeded
  overageMinor: number; // > 0 when exceeded, 0 otherwise
  percentConsumed: number; // Rounded integer percentage (can exceed 100)
  status: BudgetStatus;
  elapsedDays: number;
  daysInMonth: number;
  dailyRunRateMinor: number;
  projectedMonthEndMinor: number;
  likelyToExceedAtCurrentRate: boolean;
  forecastReady: boolean;
}

export type GoalStoredStatus = 'active' | 'paused' | 'completed';

export type GoalComputedStatus =
  | 'completed'
  | 'paused'
  | 'overdue'
  | 'on_track'
  | 'behind_pace';

export interface PersistentGoal {
  id: string;
  scopeType: BudgetScopeType;
  ownerId: string;
  ownerName: string;
  groupId: string; // '' for personal goals
  name: string;
  targetMinor: number; // Integer paise (> 0)
  currentMinor: number; // Integer paise (>= 0)
  monthlyContributionMinor: number; // Integer paise (>= 0)
  targetDate: string; // ISO YYYY-MM-DD
  status: GoalStoredStatus;
  currencyCode: CurrencyCode;
  notes?: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface GoalFormDraft {
  name: string;
  targetMajorInput: string;
  currentMajorInput: string;
  monthlyContributionMajorInput: string;
  targetDate: string;
  status: GoalStoredStatus;
  notes: string;
}

export interface EvaluatedGoal {
  goal: PersistentGoal;
  remainingMinor: number;
  percentComplete: number; // 0..100 integer
  daysRemaining: number; // Negative if past target date
  monthsRemaining: number;
  requiredMonthlyMinor: number;
  computedStatus: GoalComputedStatus;
}

export type SmartInsightMethod =
  | 'deterministic_metric'
  | 'statistical_forecast'
  | 'goal_tracking';

export type SmartInsightSeverity = 'info' | 'warning' | 'alert' | 'positive';

export interface SmartInsight {
  id: string;
  method: SmartInsightMethod;
  severity: SmartInsightSeverity;
  title: string;
  detail: string;
  metricLabel: string;
  category?: ExpenseCategory;
}

export interface AiExplanationPayload {
  scopeLabel: string;
  scopeType: BudgetScopeType;
  monthLabel: string;
  currencyCode: CurrencyCode;
  currentMonthTotalInr: number;
  previousMonthTotalInr: number;
  monthOverMonthChangePercent: number | null;
  elapsedDays: number;
  daysInMonth: number;
  topCategories: Array<{
    category: ExpenseCategory;
    spentInr: number;
    sharePercent: number;
  }>;
  budgets: Array<{
    label: string;
    limitInr: number;
    actualSpentInr: number;
    percentConsumed: number;
    status: BudgetStatus;
    projectedMonthEndInr: number | null;
    likelyToExceedAtCurrentRate: boolean;
  }>;
  goals: Array<{
    name: string;
    targetInr: number;
    currentInr: number;
    percentComplete: number;
    computedStatus: GoalComputedStatus;
  }>;
  deterministicInsights: Array<{
    method: SmartInsightMethod;
    severity: SmartInsightSeverity;
    title: string;
    detail: string;
  }>;
}

export interface AiExplanationResponse {
  summary: string;
  keyTakeaways: string[];
  practicalFocusAreas: string[];
  disclaimer: string;
  model: string;
  generatedAt: string;
}


