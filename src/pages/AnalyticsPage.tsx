import React, { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import type { AppSettings, PersonalExpense, ViewStatus } from '../types/finance';
import { calculateExpenseMetrics } from '../utils/expenseAnalytics';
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

interface AnalyticsPageProps {
  expenses: PersonalExpense[];
  settings: AppSettings;
  isAuthenticated: boolean;
  authReady: boolean;
  dataLoading: boolean;
  dataError: string | null;
  viewStatusOverride: ViewStatus;
  onRetryData: () => void;
  onOpenAddExpense: () => void;
}

export function AnalyticsPage({
  expenses,
  settings,
  isAuthenticated,
  authReady,
  dataLoading,
  dataError,
  viewStatusOverride,
  onRetryData,
  onOpenAddExpense,
}: AnalyticsPageProps) {
  const metrics = useMemo(() => calculateExpenseMetrics(expenses), [expenses]);

  const categoryItems: CategoryBreakdownItem[] = useMemo(
    () =>
      metrics.categoryTotals.map((cat) => ({
        category: cat.category,
        amount: cat.amountMinor,
        sharePercent: cat.sharePercent,
        scopeLabel: `${cat.count} ${cat.count === 1 ? 'expense' : 'expenses'}`,
      })),
    [metrics.categoryTotals]
  );

  const dailyAverageLast14Minor = useMemo(() => {
    const sum14 = metrics.dailyTrends.reduce((sum, d) => sum + d.amountMinor, 0);
    return Math.round(sum14 / Math.max(1, metrics.dailyTrends.length));
  }, [metrics.dailyTrends]);

  const isLoading =
    !authReady ||
    viewStatusOverride === 'loading' ||
    (isAuthenticated && dataLoading);
  const effectiveError =
    viewStatusOverride === 'error'
      ? 'Preview error state is active in Settings. Retry or switch back to Normal in Settings.'
      : dataError;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Spending Analytics"
        subtitle="Real-time totals, category distributions, payment rails, and daily/monthly spending trends computed from your persisted personal expenses."
      />

      {isLoading && <LoadingSkeleton variant="dashboard" />}

      {!isLoading && !isAuthenticated && (
        <SignInCard title="Sign in to analyze your personal spending" />
      )}

      {!isLoading && isAuthenticated && effectiveError && (
        <ErrorState
          title="Analytics view unavailable"
          message={effectiveError}
          onRetry={onRetryData}
        />
      )}

      {!isLoading && isAuthenticated && !effectiveError && expenses.length === 0 && (
        <EmptyState
          title="No spending data to analyze yet"
          description="Log your first personal expense in INR to see category totals, payment method shares, and daily/monthly trends."
          actionLabel="Log First Expense"
          onAction={onOpenAddExpense}
          icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
        />
      )}

      {!isLoading && isAuthenticated && !effectiveError && expenses.length > 0 && (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <MetricCard
              label="Total Expenditure"
              subtext={`${expenses.length} entries`}
              value={formatMinorINR(
                metrics.totalExpenditureMinor,
                settings.numberingStyle
              )}
              context="Exact integer-paise aggregate"
            />
            <MetricCard
              label="Monthly Expenditure"
              subtext={metrics.activeMonthLabel}
              value={formatMinorINR(
                metrics.monthlyExpenditureMinor,
                settings.numberingStyle
              )}
              context={`${metrics.activeMonthCount} ${
                metrics.activeMonthCount === 1 ? 'expense' : 'expenses'
              } in current month`}
            />
            <MetricCard
              label="Largest Category"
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
                  : '—'
              }
            />
            <MetricCard
              label="14-Day Daily Average"
              subtext="Trailing pace"
              value={formatMinorINR(dailyAverageLast14Minor, settings.numberingStyle)}
              context={`Avg per transaction: ${formatMinorINR(
                metrics.averageExpenseMinor,
                settings.numberingStyle
              )}`}
            />
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-xl p-6">
              <div className="mb-5">
                <h2 className="text-base font-semibold text-slate-900">
                  Daily & Monthly Spending Trends
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Hover or focus any column to inspect exact INR totals and entry counts
                </p>
              </div>
              <PersonalTrendChart
                dailyTrends={metrics.dailyTrends}
                monthlyTrends={metrics.monthlyTrends}
                numberingStyle={settings.numberingStyle}
                initialMode="monthly"
              />
            </div>

            <div className="bg-white border border-slate-200/90 rounded-xl p-6">
              <h2 className="text-base font-semibold text-slate-900">
                Payment Method Mix
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 mb-5">
                Volume across UPI, cards, and bank transfers
              </p>

              <div className="divide-y divide-slate-100">
                {metrics.paymentTotals.map((item) => (
                  <div
                    key={item.paymentMethod}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        {item.paymentMethod}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.sharePercent}% · {item.count}{' '}
                        {item.count === 1 ? 'entry' : 'entries'}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 tabular-figure">
                      {formatMinorINR(item.amountMinor, settings.numberingStyle)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200/90 rounded-xl p-6">
            <div className="mb-6">
              <h2 className="text-base font-semibold text-slate-900">
                Category Totals Breakdown
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Exact personal expenditure totals per category in INR
              </p>
            </div>
            <CategoryBreakdownChart
              items={categoryItems}
              numberingStyle={settings.numberingStyle}
              isMinorUnits={true}
            />
          </section>
        </>
      )}
    </div>
  );
}
