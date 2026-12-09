import React, { useMemo } from 'react';
import { ArrowRight, Pencil, Plus, Wallet } from 'lucide-react';
import { SIMULATOR_BASELINES } from '../data/illustrativeData';
import type {
  AppSettings,
  PersonalExpense,
  RouteId,
  UserGroupMembership,
  ViewStatus,
} from '../types/finance';
import { calculateExpenseMetrics } from '../utils/expenseAnalytics';
import {
  calculateCategorySavings,
  formatDisplayDate,
  formatINR,
} from '../utils/format';
import { getRoleLabel } from '../utils/groupValidation';
import { formatMinorINR } from '../utils/money';
import {
  CategoryBreakdownChart,
  type CategoryBreakdownItem,
} from '../components/charts/CategoryBreakdownChart';
import { PersonalTrendChart } from '../components/charts/PersonalTrendChart';
import { MetricCard } from '../components/ui/MetricCard';
import { PageHeader } from '../components/ui/PageHeader';
import { SignInCard } from '../components/ui/SignInCard';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '../components/ui/StateFeedback';

interface DashboardPageProps {
  expenses: PersonalExpense[];
  memberships: UserGroupMembership[];
  settings: AppSettings;
  isAuthenticated: boolean;
  authReady: boolean;
  dataLoading: boolean;
  dataError: string | null;
  viewStatusOverride: ViewStatus;
  onRetryData: () => void;
  onNavigate: (route: RouteId) => void;
  onOpenAddExpense: () => void;
  onEditExpense: (expense: PersonalExpense) => void;
}

export function DashboardPage({
  expenses,
  memberships,
  settings,
  isAuthenticated,
  authReady,
  dataLoading,
  dataError,
  viewStatusOverride,
  onRetryData,
  onNavigate,
  onOpenAddExpense,
  onEditExpense,
}: DashboardPageProps) {
  const metrics = useMemo(() => calculateExpenseMetrics(expenses), [expenses]);

  const topCategories: CategoryBreakdownItem[] = useMemo(
    () =>
      metrics.categoryTotals.slice(0, 5).map((cat) => ({
        category: cat.category,
        amount: cat.amountMinor,
        sharePercent: cat.sharePercent,
        scopeLabel: `${cat.count} ${cat.count === 1 ? 'entry' : 'entries'}`,
      })),
    [metrics.categoryTotals]
  );

  const foodDeliveryBaseline = SIMULATOR_BASELINES[0];
  const foodTrimPreview = calculateCategorySavings(
    foodDeliveryBaseline.currentMonthly,
    20
  );

  const primaryGroup = memberships[0] ?? null;

  const isLoading =
    !authReady ||
    viewStatusOverride === 'loading' ||
    (isAuthenticated && dataLoading);
  const effectiveError =
    viewStatusOverride === 'error'
      ? 'Preview error state is active in Settings. Retry or switch back to Normal in Settings.'
      : dataError;

  const renderFamilyHubCard = (compact: boolean) => (
    <div className="bg-white border border-slate-200/90 rounded-xl p-6">
      <p className="text-xs font-medium text-[#0D6E52]">
        Family Hub ·{' '}
        {memberships.length > 0
          ? `${memberships.length} ${memberships.length === 1 ? 'Active Group' : 'Active Groups'}`
          : 'Groups & Roles'}
      </p>
      <h2 className="mt-1 text-base font-semibold text-slate-900">
        {primaryGroup ? primaryGroup.groupName : 'Create or join a shared group'}
      </h2>
      <p className="mt-1 text-xs text-slate-600 leading-relaxed">
        {primaryGroup ? (
          <>
            Your role: <strong className="font-medium text-slate-800">{getRoleLabel(primaryGroup.role)}</strong>
            {memberships.length > 1
              ? ` · Plus ${memberships.length - 1} other ${
                  memberships.length - 1 === 1 ? 'group' : 'groups'
                }.`
              : ' · Manage members, invitations, and shared INR expenses.'}
          </>
        ) : (
          'Start a family household or friends circle, invite members with expiring links, and explicitly share expenses with a chosen group.'
        )}
      </p>
      <button
        type="button"
        onClick={() => onNavigate('family-hub')}
        className={
          compact
            ? 'mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#0D6E52] hover:underline cursor-pointer'
            : 'mt-5 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer'
        }
      >
        <span>{primaryGroup ? 'Open Family Hub' : 'Go to Family Hub'}</span>
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="Financial Overview"
        subtitle={
          isAuthenticated
            ? `Private personal expense summary for ${settings.displayName}, synced persistently to Firestore in INR.`
            : 'Sign in with Email & Password or Google to track private INR expenses and collaborate in shared family groups.'
        }
        actions={
          isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenAddExpense}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Log Expense</span>
            </button>
          ) : undefined
        }
      />

      {isLoading && <LoadingSkeleton variant="dashboard" />}

      {!isLoading && !isAuthenticated && (
        <div className="space-y-6">
          <SignInCard />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto">
            <div className="bg-white border border-slate-200/90 rounded-xl p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#0D6E52]">Shared Households</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">
                  Family Hub & Role Permissions
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Create family or friends groups, send expiring invites, and control Owner, Member, and Viewer access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('family-hub')}
                className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open
              </button>
            </div>
            <div className="bg-[#132238] text-white rounded-xl p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-emerald-300">Modeling Workbench</p>
                <p className="mt-0.5 text-sm font-semibold text-white">
                  Financial Impact Simulator
                </p>
                <p className="mt-0.5 text-xs text-slate-300">
                  Test transparent what-if savings scenarios anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="px-3 py-1.5 text-xs font-medium text-[#132238] bg-white hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Launch
              </button>
            </div>
          </div>
        </div>
      )}

      {!isLoading && isAuthenticated && effectiveError && (
        <ErrorState
          title="Could not load your personal expenses"
          message={effectiveError}
          onRetry={onRetryData}
        />
      )}

      {!isLoading && isAuthenticated && !effectiveError && expenses.length === 0 && (
        <div className="space-y-6">
          <EmptyState
            title="No private personal expenses recorded yet"
            description="Your private Firestore ledger is ready. Log your first INR expense—either strictly private or explicitly shared with a group—to unlock live totals and trends."
            actionLabel="Log Your First Expense"
            onAction={onOpenAddExpense}
            icon={<Wallet className="h-5 w-5" aria-hidden="true" />}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {renderFamilyHubCard(true)}

            <div className="bg-[#132238] text-white rounded-xl p-6">
              <p className="text-xs font-medium text-emerald-300">
                Financial Impact Simulator
              </p>
              <h2 className="mt-1 text-base font-semibold text-white">
                Explore deterministic savings impact
              </h2>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                Reducing Food Delivery by 20% saves{' '}
                <span className="tabular-figure text-emerald-300 font-medium">
                  {formatINR(foodTrimPreview.monthlySaved, settings.numberingStyle)}/mo
                </span>{' '}
                or{' '}
                <span className="tabular-figure text-white font-semibold">
                  {formatINR(foodTrimPreview.annualSaved, settings.numberingStyle)}/yr
                </span>
                .
              </p>
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 hover:underline cursor-pointer"
              >
                <span>Launch Impact Simulator</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {!isLoading && isAuthenticated && !effectiveError && expenses.length > 0 && (
        <>
          {/* 4-Column Live KPI Strip */}
          <section aria-label="Personal expenditure summary">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricCard
                label="Private Expenditure"
                subtext="All recorded"
                value={formatMinorINR(
                  metrics.totalExpenditureMinor,
                  settings.numberingStyle
                )}
                context={`${expenses.length} ${
                  expenses.length === 1 ? 'private expense' : 'private expenses'
                } saved`}
              />
              <MetricCard
                label="Monthly Expenditure"
                subtext={metrics.activeMonthLabel}
                value={formatMinorINR(
                  metrics.monthlyExpenditureMinor,
                  settings.numberingStyle
                )}
                context={`${metrics.activeMonthCount} ${
                  metrics.activeMonthCount === 1 ? 'entry' : 'entries'
                } this month`}
              />
              <MetricCard
                label="Top Spending Category"
                subtext={
                  metrics.categoryTotals[0]
                    ? `${metrics.categoryTotals[0].sharePercent}% share`
                    : undefined
                }
                value={metrics.categoryTotals[0]?.category ?? '—'}
                context={
                  metrics.categoryTotals[0]
                    ? formatMinorINR(
                        metrics.categoryTotals[0].amountMinor,
                        settings.numberingStyle
                      )
                    : 'No category data'
                }
              />
              <MetricCard
                label="Average Expense"
                subtext="Per transaction"
                value={formatMinorINR(
                  metrics.averageExpenseMinor,
                  settings.numberingStyle
                )}
                context={`Across ${metrics.categoryTotals.length} active ${
                  metrics.categoryTotals.length === 1 ? 'category' : 'categories'
                }`}
              />
            </div>
          </section>

          {/* Daily & Monthly Spending Trend + Category Totals */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-xl p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Personal Spending Trends
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Switch between daily (14 days) and monthly (6 months) totals computed from your saved private records
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="text-xs font-medium text-[#0D6E52] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Analytics
                </button>
              </div>
              <PersonalTrendChart
                dailyTrends={metrics.dailyTrends}
                monthlyTrends={metrics.monthlyTrends}
                numberingStyle={settings.numberingStyle}
              />
            </div>

            <div className="bg-white border border-slate-200/90 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-5">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Category Totals
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Exact sums stored in integer paise
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('budgets')}
                    className="text-xs font-medium text-[#0D6E52] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Budgets
                  </button>
                </div>
                <CategoryBreakdownChart
                  items={topCategories}
                  numberingStyle={settings.numberingStyle}
                  isMinorUnits={true}
                />
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
                Owner-scoped Firestore records · INR currency
              </div>
            </div>
          </section>

          {/* Recent Personal Expenses + Pathways */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Recent Private Expenses
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Visible only to your account · Never shared automatically
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('transactions')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0D6E52] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Manage all</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {expenses.slice(0, 6).map((expense) => (
                  <div
                    key={expense.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {expense.description}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        {expense.category} · {expense.paymentMethod}
                        {expense.merchant ? ` · ${expense.merchant}` : ''} ·{' '}
                        {formatDisplayDate(expense.expenseDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <p className="text-sm font-semibold text-slate-900 tabular-figure whitespace-nowrap">
                        {formatMinorINR(expense.amountMinor, settings.numberingStyle)}
                      </p>
                      <button
                        type="button"
                        onClick={() => onEditExpense(expense)}
                        aria-label={`Edit ${expense.description}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {renderFamilyHubCard(false)}

              <div className="bg-[#132238] text-white rounded-xl p-6">
                <p className="text-xs font-medium text-emerald-300">
                  Financial Impact Simulator
                </p>
                <h2 className="mt-1 text-base font-semibold text-white">
                  Explore what-if spending shifts
                </h2>
                <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                  Reducing <span className="text-white font-medium">Food Delivery</span>{' '}
                  by 20% saves{' '}
                  <span className="tabular-figure text-emerald-300 font-medium">
                    {formatINR(foodTrimPreview.monthlySaved, settings.numberingStyle)}/mo
                  </span>{' '}
                  or{' '}
                  <span className="tabular-figure text-white font-semibold">
                    {formatINR(foodTrimPreview.annualSaved, settings.numberingStyle)}/yr
                  </span>
                  .
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('simulator')}
                  className="mt-5 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-[#132238] bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Launch Impact Simulator</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
