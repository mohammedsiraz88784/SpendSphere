import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { BudgetFormModal } from '../components/budgets/BudgetFormModal';
import {
  GoalFormModal,
  GoalProgressModal,
} from '../components/budgets/GoalFormModal';
import { SmartInsightsSection } from '../components/budgets/SmartInsightsSection';
import { ErrorState, LoadingSkeleton } from '../components/ui/StateFeedback';
import { useDemoSession } from '../context/DemoSessionContext';
import {
  createGroupBudget,
  createGroupGoal,
  createPersonalBudget,
  createPersonalGoal,
  deleteGroupBudget,
  deleteGroupGoal,
  deletePersonalBudget,
  deletePersonalGoal,
  subscribeGroupBudgets,
  subscribeGroupGoals,
  subscribePersonalBudgets,
  subscribePersonalGoals,
  updateGroupBudget,
  updateGroupGoal,
  updatePersonalBudget,
  updatePersonalGoal,
} from '../firebase/budgetGoalService';
import { subscribeGroupExpenses } from '../firebase/groupService';
import type {
  AppSettings,
  BudgetFormDraft,
  BudgetStatus,
  GoalComputedStatus,
  GoalFormDraft,
  PersistentBudget,
  PersistentGoal,
  PersonalExpense,
  SharedGroupExpense,
  UserGroupMembership,
  ViewStatus,
} from '../types/finance';
import {
  buildSanitizedAiSummaryPayload,
  evaluateBudgets,
  evaluateGoals,
  generateSmartInsights,
} from '../utils/budgetsAndInsights';
import { formatMinorINR, formatMinorToMajorInput } from '../utils/money';

interface BudgetsPageProps {
  user: {
    uid: string;
    email: string | null;
    emailVerified: boolean;
  } | null;
  authReady: boolean;
  personalExpenses: PersonalExpense[];
  memberships: UserGroupMembership[];
  settings: AppSettings;
  viewStatus: ViewStatus;
  onRefresh: () => void;
  onSignIn: () => void;
}

function formatFriendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission')) {
        return 'Permission denied by Firestore rules. Verify your group role and sign-in status.';
      }
      return parsed.error;
    }
  } catch {
    // plain message
  }
  return raw || 'Unable to complete this action right now.';
}

function budgetStatusMeta(status: BudgetStatus): {
  label: string;
  textClass: string;
  barClass: string;
} {
  switch (status) {
    case 'exceeded':
      return {
        label: 'Exceeded',
        textClass: 'text-rose-700',
        barClass: 'bg-rose-600',
      };
    case 'approaching':
      return {
        label: 'Approaching limit',
        textClass: 'text-amber-700',
        barClass: 'bg-amber-500',
      };
    default:
      return {
        label: 'On track',
        textClass: 'text-emerald-700',
        barClass: 'bg-emerald-600',
      };
  }
}

function goalStatusMeta(status: GoalComputedStatus): {
  label: string;
  textClass: string;
  barClass: string;
} {
  switch (status) {
    case 'completed':
      return {
        label: 'Completed',
        textClass: 'text-emerald-700',
        barClass: 'bg-emerald-600',
      };
    case 'paused':
      return {
        label: 'Paused',
        textClass: 'text-slate-600',
        barClass: 'bg-slate-400',
      };
    case 'overdue':
      return {
        label: 'Overdue',
        textClass: 'text-rose-700',
        barClass: 'bg-rose-600',
      };
    case 'behind_pace':
      return {
        label: 'Behind pace',
        textClass: 'text-amber-700',
        barClass: 'bg-amber-500',
      };
    default:
      return {
        label: 'On track',
        textClass: 'text-emerald-700',
        barClass: 'bg-emerald-600',
      };
  }
}

function formatRoleLabel(role: string): string {
  if (role === 'owner') return 'Owner';
  if (role === 'member') return 'Member';
  return 'Viewer';
}

export function BudgetsPage({
  user,
  authReady,
  personalExpenses,
  memberships,
  settings,
  viewStatus,
  onRefresh,
  onSignIn,
}: BudgetsPageProps) {
  const demo = useDemoSession();
  // 'personal' or a joined groupId
  const [selectedScopeId, setSelectedScopeId] = useState<string>('personal');

  const [budgets, setBudgets] = useState<PersistentBudget[]>([]);
  const [goals, setGoals] = useState<PersistentGoal[]>([]);
  const [groupExpenses, setGroupExpenses] = useState<SharedGroupExpense[]>([]);
  const [loadingScopeData, setLoadingScopeData] = useState(false);
  const [scopeError, setScopeError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<PersistentBudget | null>(null);

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<PersistentGoal | null>(null);
  const [progressGoal, setProgressGoal] = useState<PersistentGoal | null>(null);

  const [confirmDeleteBudgetId, setConfirmDeleteBudgetId] = useState<string | null>(
    null
  );
  const [confirmDeleteGoalId, setConfirmDeleteGoalId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);

  // Reset to personal scope if the previously selected group is no longer in memberships
  useEffect(() => {
    if (
      selectedScopeId !== 'personal' &&
      !memberships.some((m) => m.groupId === selectedScopeId)
    ) {
      setSelectedScopeId('personal');
    }
  }, [selectedScopeId, memberships]);

  const activeMembership = useMemo(
    () => memberships.find((m) => m.groupId === selectedScopeId) ?? null,
    [memberships, selectedScopeId]
  );

  const scopeType = activeMembership ? 'group' : 'personal';
  const scopeLabel = activeMembership
    ? activeMembership.groupName
    : `${settings.displayName || 'Personal'} (Personal)`;

  const canManageBudgets =
    scopeType === 'personal' || activeMembership?.role === 'owner';
  const canWriteGoals =
    scopeType === 'personal' ||
    activeMembership?.role === 'owner' ||
    activeMembership?.role === 'member';
  const isGroupViewer = activeMembership?.role === 'viewer';

  const uid = user?.uid ?? null;

  // Subscribe to live Firestore budgets, goals, and (when in group scope) group expenses
  useEffect(() => {
    if (!authReady || !uid) {
      setBudgets([]);
      setGoals([]);
      setGroupExpenses([]);
      setLoadingScopeData(false);
      setScopeError(null);
      return;
    }

    if (demo.isDemoActive && demo.workspace) {
      if (activeMembership) {
        const groupId = activeMembership.groupId;
        setBudgets(demo.workspace.groupBudgetsByGroup[groupId] ?? []);
        setGoals(demo.workspace.groupGoalsByGroup[groupId] ?? []);
        setGroupExpenses(demo.workspace.groupExpensesByGroup[groupId] ?? []);
      } else {
        setBudgets(demo.workspace.personalBudgets);
        setGoals(demo.workspace.personalGoals);
        setGroupExpenses([]);
      }
      setLoadingScopeData(false);
      setScopeError(demo.demoError);
      return;
    }

    let cancelled = false;
    setLoadingScopeData(true);
    setScopeError(null);
    setConfirmDeleteBudgetId(null);
    setConfirmDeleteGoalId(null);

    const unsubscribers: Array<() => void> = [];
    let pendingSources = activeMembership ? 3 : 2;
    const markLoaded = () => {
      pendingSources -= 1;
      if (!cancelled && pendingSources <= 0) {
        setLoadingScopeData(false);
      }
    };

    const handleSubError = (err: Error) => {
      if (cancelled) return;
      setScopeError(formatFriendlyError(err));
      setLoadingScopeData(false);
    };

    if (activeMembership) {
      const groupId = activeMembership.groupId;
      let budgetsReady = false;
      let goalsReady = false;
      let expensesReady = false;

      unsubscribers.push(
        subscribeGroupBudgets(
          groupId,
          (items) => {
            if (cancelled) return;
            setBudgets(items);
            if (!budgetsReady) {
              budgetsReady = true;
              markLoaded();
            }
          },
          handleSubError
        )
      );

      unsubscribers.push(
        subscribeGroupGoals(
          groupId,
          (items) => {
            if (cancelled) return;
            setGoals(items);
            if (!goalsReady) {
              goalsReady = true;
              markLoaded();
            }
          },
          handleSubError
        )
      );

      unsubscribers.push(
        subscribeGroupExpenses(
          groupId,
          (items) => {
            if (cancelled) return;
            setGroupExpenses(items);
            if (!expensesReady) {
              expensesReady = true;
              markLoaded();
            }
          },
          handleSubError
        )
      );
    } else {
      setGroupExpenses([]);
      let budgetsReady = false;
      let goalsReady = false;

      unsubscribers.push(
        subscribePersonalBudgets(
          uid,
          (items) => {
            if (cancelled) return;
            setBudgets(items);
            if (!budgetsReady) {
              budgetsReady = true;
              markLoaded();
            }
          },
          handleSubError
        )
      );

      unsubscribers.push(
        subscribePersonalGoals(
          uid,
          settings.displayName || 'You',
          (items) => {
            if (cancelled) return;
            setGoals(items);
            if (!goalsReady) {
              goalsReady = true;
              markLoaded();
            }
          },
          handleSubError
        )
      );
    }

    return () => {
      cancelled = true;
      unsubscribers.forEach((fn) => fn());
    };
  }, [
    authReady,
    uid,
    activeMembership,
    settings.displayName,
    demo.isDemoActive,
    demo.workspace,
    demo.demoError,
  ]);

  const scopedExpenses = useMemo(
    () => (scopeType === 'group' ? groupExpenses : personalExpenses),
    [scopeType, groupExpenses, personalExpenses]
  );

  const evaluatedBudgets = useMemo(
    () =>
      evaluateBudgets({
        budgets,
        expenses: scopedExpenses,
        scopeType,
        groupId: activeMembership?.groupId,
      }),
    [budgets, scopedExpenses, scopeType, activeMembership?.groupId]
  );

  const evaluatedGoals = useMemo(
    () => evaluateGoals({ goals }),
    [goals]
  );

  const insightsBundle = useMemo(
    () =>
      generateSmartInsights({
        scopeLabel,
        scopeType,
        groupId: activeMembership?.groupId,
        expenses: scopedExpenses,
        evaluatedBudgets,
        evaluatedGoals,
        numberingStyle: settings.numberingStyle,
      }),
    [
      scopeLabel,
      scopeType,
      activeMembership?.groupId,
      scopedExpenses,
      evaluatedBudgets,
      evaluatedGoals,
      settings.numberingStyle,
    ]
  );

  const aiPayload = useMemo(
    () =>
      buildSanitizedAiSummaryPayload({
        scopeLabel,
        scopeType,
        insightsBundle,
        evaluatedBudgets,
        evaluatedGoals,
      }),
    [scopeLabel, scopeType, insightsBundle, evaluatedBudgets, evaluatedGoals]
  );

  // KPI metrics
  const overallBudgetEval = evaluatedBudgets.find(
    (b) => b.budget.budgetKind === 'overall'
  );
  const categoryBudgetEvals = evaluatedBudgets.filter(
    (b) => b.budget.budgetKind === 'category'
  );

  const totalConfiguredBudgetMinor = overallBudgetEval
    ? overallBudgetEval.budget.limitMinor
    : categoryBudgetEvals.reduce((sum, item) => sum + item.budget.limitMinor, 0);

  const exceededCount = evaluatedBudgets.filter(
    (b) => b.status === 'exceeded'
  ).length;
  const paceRiskCount = evaluatedBudgets.filter(
    (b) => b.likelyToExceedAtCurrentRate
  ).length;

  const totalGoalsTargetMinor = evaluatedGoals.reduce(
    (sum, g) => sum + g.goal.targetMinor,
    0
  );
  const totalGoalsSavedMinor = evaluatedGoals.reduce(
    (sum, g) => sum + Math.min(g.goal.currentMinor, g.goal.targetMinor),
    0
  );

  // Mutation handlers
  const handleSaveBudget = async (draft: BudgetFormDraft) => {
    if (!uid) throw new Error('Please sign in first.');
    setActionFeedback(null);
    if (demo.isDemoActive) {
      const groupId =
        scopeType === 'group' && activeMembership ? activeMembership.groupId : null;
      demo.saveDemoBudget(scopeType, groupId, draft, editingBudget?.id);
      setActionFeedback(
        editingBudget
          ? `${scopeType === 'group' ? 'Group' : 'Personal'} budget updated in demo session.`
          : `${scopeType === 'group' ? 'Group' : 'Personal'} monthly budget created in demo session.`
      );
      return;
    }
    if (scopeType === 'group' && activeMembership) {
      if (editingBudget) {
        await updateGroupBudget(
          activeMembership.groupId,
          editingBudget.id,
          draft,
          budgets
        );
        setActionFeedback('Group budget updated.');
      } else {
        await createGroupBudget(uid, activeMembership.groupId, draft, budgets);
        setActionFeedback('Group monthly budget created.');
      }
    } else if (editingBudget) {
      await updatePersonalBudget(uid, editingBudget.id, draft, budgets);
      setActionFeedback('Personal budget updated.');
    } else {
      await createPersonalBudget(uid, draft, budgets);
      setActionFeedback('Personal monthly budget created.');
    }
  };

  const handleDeleteBudget = async (budgetId: string) => {
    if (!uid) return;
    setBusyDeleteId(budgetId);
    setActionFeedback(null);
    try {
      if (demo.isDemoActive) {
        const groupId =
          scopeType === 'group' && activeMembership ? activeMembership.groupId : null;
        demo.deleteDemoBudget(scopeType, groupId, budgetId);
        setConfirmDeleteBudgetId(null);
        setActionFeedback('Budget deleted from demo session.');
        return;
      }
      if (scopeType === 'group' && activeMembership) {
        await deleteGroupBudget(activeMembership.groupId, budgetId);
      } else {
        await deletePersonalBudget(uid, budgetId);
      }
      setConfirmDeleteBudgetId(null);
      setActionFeedback('Budget deleted.');
    } catch (error) {
      setScopeError(formatFriendlyError(error));
    } finally {
      setBusyDeleteId(null);
    }
  };

  const handleSaveGoal = async (draft: GoalFormDraft) => {
    if (!uid) throw new Error('Please sign in first.');
    setActionFeedback(null);
    if (demo.isDemoActive) {
      const groupId =
        scopeType === 'group' && activeMembership ? activeMembership.groupId : null;
      demo.saveDemoGoal(scopeType, groupId, draft, editingGoal?.id);
      setActionFeedback(
        editingGoal
          ? `${scopeType === 'group' ? 'Group' : 'Personal'} goal updated in demo session.`
          : `${scopeType === 'group' ? 'Group' : 'Personal'} savings goal created in demo session.`
      );
      return;
    }
    if (scopeType === 'group' && activeMembership) {
      if (editingGoal) {
        await updateGroupGoal(activeMembership.groupId, editingGoal.id, draft);
        setActionFeedback('Group goal updated.');
      } else {
        await createGroupGoal(
          uid,
          settings.displayName || 'Member',
          activeMembership.groupId,
          draft
        );
        setActionFeedback('Group savings goal created.');
      }
    } else if (editingGoal) {
      await updatePersonalGoal(uid, editingGoal.id, draft);
      setActionFeedback('Personal goal updated.');
    } else {
      await createPersonalGoal(uid, draft);
      setActionFeedback('Personal savings goal created.');
    }
  };

  const handleQuickProgressUpdate = async (
    goal: PersistentGoal,
    nextCurrentMinor: number
  ) => {
    if (!uid) throw new Error('Please sign in first.');
    const nextStatus =
      nextCurrentMinor >= goal.targetMinor
        ? 'completed'
        : goal.status === 'completed'
          ? 'active'
          : goal.status;

    const draft: GoalFormDraft = {
      name: goal.name,
      targetMajorInput: formatMinorToMajorInput(goal.targetMinor),
      currentMajorInput: formatMinorToMajorInput(nextCurrentMinor),
      monthlyContributionMajorInput: formatMinorToMajorInput(
        goal.monthlyContributionMinor
      ),
      targetDate: goal.targetDate,
      status: nextStatus,
      notes: goal.notes ?? '',
    };

    if (demo.isDemoActive) {
      demo.saveDemoGoal(
        goal.scopeType,
        goal.scopeType === 'group' ? goal.groupId ?? null : null,
        draft,
        goal.id
      );
      setActionFeedback(`Updated progress for "${goal.name}" in demo session.`);
      return;
    }

    if (goal.scopeType === 'group' && goal.groupId) {
      await updateGroupGoal(goal.groupId, goal.id, draft);
    } else {
      await updatePersonalGoal(uid, goal.id, draft);
    }
    setActionFeedback(`Updated progress for "${goal.name}".`);
  };

  const handleDeleteGoal = async (goal: PersistentGoal) => {
    if (!uid) return;
    setBusyDeleteId(goal.id);
    setActionFeedback(null);
    try {
      if (demo.isDemoActive) {
        demo.deleteDemoGoal(
          goal.scopeType,
          goal.scopeType === 'group' ? goal.groupId ?? null : null,
          goal.id
        );
        setConfirmDeleteGoalId(null);
        setActionFeedback(`Goal "${goal.name}" deleted from demo session.`);
        return;
      }
      if (goal.scopeType === 'group' && goal.groupId) {
        await deleteGroupGoal(goal.groupId, goal.id);
      } else {
        await deletePersonalGoal(uid, goal.id);
      }
      setConfirmDeleteGoalId(null);
      setActionFeedback(`Goal "${goal.name}" deleted.`);
    } catch (error) {
      setScopeError(formatFriendlyError(error));
    } finally {
      setBusyDeleteId(null);
    }
  };

  if (viewStatus === 'loading' || !authReady) {
    return <LoadingSkeleton variant="cards" rows={4} />;
  }

  if (viewStatus === 'error') {
    return (
      <ErrorState
        title="Unable to load Budgets & Goals"
        message="Please retry to reconnect to your workspace."
        onRetry={onRefresh}
      />
    );
  }

  if (!user) {
    return (
      <div className="space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="max-w-2xl">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Budgets, Savings Goals & Smart Insights
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Set personal and group monthly budgets (overall or category-specific),
              track savings goals with required monthly pace, review deterministic
              spending alerts and run-rate forecasts, and optionally explain your
              aggregated summary with Gemini AI.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onSignIn}
                className="whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Sign in to manage budgets & goals
              </button>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                Owner-isolated personal budgets · Role-enforced group budgets
              </span>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const canDeleteGoal = (goal: PersistentGoal): boolean => {
    if (scopeType === 'personal') return true;
    if (activeMembership?.role === 'owner') return true;
    if (activeMembership?.role === 'member' && goal.ownerId === user.uid) {
      return true;
    }
    return false;
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Scope Switcher */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Budgets, Savings Goals & Smart Insights
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {insightsBundle.monthContext.monthLabel} · Day{' '}
              {insightsBundle.monthContext.elapsedDays} of{' '}
              {insightsBundle.monthContext.daysInMonth} · Active scope:{' '}
              <span className="font-medium text-slate-700">{scopeLabel}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManageBudgets && (
              <button
                type="button"
                onClick={() => {
                  setEditingBudget(null);
                  setBudgetModalOpen(true);
                }}
                className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" />
                New budget
              </button>
            )}
            {canWriteGoals && (
              <button
                type="button"
                onClick={() => {
                  setEditingGoal(null);
                  setGoalModalOpen(true);
                }}
                className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Target className="h-3.5 w-3.5 text-emerald-700" />
                New goal
              </button>
            )}
          </div>
        </div>

        {/* Scope Selector Tabs */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setSelectedScopeId('personal')}
            className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedScopeId === 'personal'
                ? 'border-emerald-700 bg-emerald-50/70 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Personal
          </button>

          {memberships.map((membership) => (
            <button
              key={membership.groupId}
              type="button"
              onClick={() => setSelectedScopeId(membership.groupId)}
              className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                selectedScopeId === membership.groupId
                  ? 'border-emerald-700 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              {membership.groupName} · {formatRoleLabel(membership.role)}
            </button>
          ))}
        </div>

        {/* Role Governance Notice for Group Scope */}
        {activeMembership && (
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {isGroupViewer ? (
              <span>
                Viewer role in {activeMembership.groupName} · Read-only access to
                group budgets, savings goals, and shared analytics.
              </span>
            ) : activeMembership.role === 'member' ? (
              <span>
                Member role in {activeMembership.groupName} · Group budgets are
                configured by the group owner; you can view all budgets and
                create or update shared savings goals.
              </span>
            ) : (
              <span>
                Owner role in {activeMembership.groupName} · Group budgets and
                goals evaluate strictly against recorded shared group expenses
                (private member expenses are never included).
              </span>
            )}
          </div>
        )}

        {scopeError && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {scopeError}
          </div>
        )}

        {actionFeedback && (
          <div className="mt-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
            <span>{actionFeedback}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="font-medium text-emerald-800 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Actual spend ({insightsBundle.monthContext.monthLabel})</span>
            <Wallet className="h-4 w-4 text-slate-400" />
          </div>
          <p className="tabular-figure mt-2 text-2xl font-semibold text-slate-900">
            {formatMinorINR(
              insightsBundle.currentMonthTotalMinor,
              settings.numberingStyle
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {insightsBundle.monthOverMonthChangePercent !== null
              ? `${insightsBundle.monthOverMonthChangePercent >= 0 ? '+' : ''}${insightsBundle.monthOverMonthChangePercent}% vs last month (${formatMinorINR(insightsBundle.previousMonthTotalMinor, settings.numberingStyle)})`
              : 'No prior month baseline recorded yet'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              {overallBudgetEval ? 'Overall monthly budget' : 'Category budgets total'}
            </span>
            <CheckCircle2 className="h-4 w-4 text-slate-400" />
          </div>
          <p className="tabular-figure mt-2 text-2xl font-semibold text-slate-900">
            {evaluatedBudgets.length > 0
              ? formatMinorINR(totalConfiguredBudgetMinor, settings.numberingStyle)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {evaluatedBudgets.length === 0
              ? 'No monthly budgets set yet'
              : `${evaluatedBudgets.length} active · ${exceededCount} exceeded`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pace forecast alerts</span>
            <TrendingUp className="h-4 w-4 text-slate-400" />
          </div>
          <p className="tabular-figure mt-2 text-2xl font-semibold text-slate-900">
            {paceRiskCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {paceRiskCount > 0
              ? 'Projected to exceed at current daily rate (estimate)'
              : 'No budgets projected to exceed at current rate'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Savings goals funded</span>
            <Target className="h-4 w-4 text-slate-400" />
          </div>
          <p className="tabular-figure mt-2 text-2xl font-semibold text-slate-900">
            {evaluatedGoals.length > 0
              ? formatMinorINR(totalGoalsSavedMinor, settings.numberingStyle)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {evaluatedGoals.length > 0
              ? `of ${formatMinorINR(totalGoalsTargetMinor, settings.numberingStyle)} across ${evaluatedGoals.length} goal${evaluatedGoals.length === 1 ? '' : 's'}`
              : 'No savings goals created yet'}
          </p>
        </div>
      </section>

      {/* Smart Insights & Optional Gemini AI Explanation */}
      <SmartInsightsSection
        scopeKey={selectedScopeId}
        scopeLabel={scopeLabel}
        monthLabel={insightsBundle.monthContext.monthLabel}
        insights={insightsBundle.insights}
        aiPayload={aiPayload}
        canRequestAi={Boolean(user) && !demo.isDemoActive}
        hasAnyData={
          insightsBundle.currentMonthTotalMinor > 0 ||
          evaluatedBudgets.length > 0 ||
          evaluatedGoals.length > 0
        }
      />

      {/* Monthly Budgets Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Monthly Budgets
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Overall and category-specific limits evaluated against actual{' '}
              {insightsBundle.monthContext.monthLabel} expenses.
            </p>
          </div>
          {canManageBudgets && (
            <button
              type="button"
              onClick={() => {
                setEditingBudget(null);
                setBudgetModalOpen(true);
              }}
              className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-700" />
              Add budget
            </button>
          )}
        </div>

        {loadingScopeData ? (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-36 animate-pulse rounded-lg border border-slate-200 bg-slate-50"
              />
            ))}
          </div>
        ) : evaluatedBudgets.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
            <p className="text-sm font-medium text-slate-800">
              No monthly budgets configured for {scopeLabel}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Create an overall monthly spending cap or category-specific limits
              like Food Delivery or Groceries &amp; Kirana.
            </p>
            {canManageBudgets && (
              <button
                type="button"
                onClick={() => {
                  setEditingBudget(null);
                  setBudgetModalOpen(true);
                }}
                className="mt-4 inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Create first budget
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {evaluatedBudgets.map((item) => {
              const meta = budgetStatusMeta(item.status);
              const title =
                item.budget.budgetKind === 'overall'
                  ? 'Overall Monthly Budget'
                  : item.budget.category;
              const barWidth = Math.min(100, Math.max(0, item.percentConsumed));
              const isConfirmingDelete = confirmDeleteBudgetId === item.budget.id;

              return (
                <article
                  key={item.budget.id}
                  className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {title}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {item.budget.budgetKind === 'overall'
                            ? 'All categories combined'
                            : 'Category cap'}{' '}
                          · Alert at {item.budget.warningThresholdPercent}% ·{' '}
                          <span className={`font-semibold ${meta.textClass}`}>
                            {meta.label}
                          </span>
                        </p>
                      </div>

                      {canManageBudgets && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${title}`}
                            onClick={() => {
                              setEditingBudget(item.budget);
                              setBudgetModalOpen(true);
                            }}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${title}`}
                            onClick={() =>
                              setConfirmDeleteBudgetId(
                                isConfirmingDelete ? null : item.budget.id
                              )
                            }
                            className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Primary Budget Figures */}
                    <div className="mt-3 grid grid-cols-3 gap-2 border-y border-slate-100 py-2.5 text-xs">
                      <div>
                        <span className="block text-[11px] text-slate-500">
                          Actual spent
                        </span>
                        <span className="tabular-figure mt-0.5 block font-semibold text-slate-900">
                          {formatMinorINR(
                            item.actualSpentMinor,
                            settings.numberingStyle
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500">
                          Budget limit
                        </span>
                        <span className="tabular-figure mt-0.5 block font-semibold text-slate-900">
                          {formatMinorINR(
                            item.budget.limitMinor,
                            settings.numberingStyle
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500">
                          {item.overageMinor > 0 ? 'Exceeded by' : 'Remaining'}
                        </span>
                        <span
                          className={`tabular-figure mt-0.5 block font-semibold ${
                            item.overageMinor > 0
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {formatMinorINR(
                            item.overageMinor > 0
                              ? item.overageMinor
                              : item.remainingMinor,
                            settings.numberingStyle
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">Consumed</span>
                        <span
                          className={`tabular-figure font-semibold ${meta.textClass}`}
                        >
                          {item.percentConsumed}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${meta.barClass}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>

                    {/* Pace projection line */}
                    {item.forecastReady && (
                      <div
                        className={`mt-3 flex items-start gap-1.5 text-[11px] ${
                          item.likelyToExceedAtCurrentRate
                            ? 'text-amber-800'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.likelyToExceedAtCurrentRate && (
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        )}
                        <span>
                          Pace estimate: ~
                          {formatMinorINR(
                            item.projectedMonthEndMinor,
                            settings.numberingStyle
                          )}{' '}
                          by month-end at{' '}
                          {formatMinorINR(
                            item.dailyRunRateMinor,
                            settings.numberingStyle
                          )}
                          /day ({item.elapsedDays}/{item.daysInMonth} days).
                        </span>
                      </div>
                    )}

                    {item.budget.notes && (
                      <p className="mt-2 text-[11px] text-slate-500">
                        Note: {item.budget.notes}
                      </p>
                    )}
                  </div>

                  {isConfirmingDelete && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs">
                      <span className="text-rose-900">Delete this budget?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBudgetId(null)}
                          className="font-medium text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyDeleteId === item.budget.id}
                          onClick={() => void handleDeleteBudget(item.budget.id)}
                          className="rounded bg-rose-700 px-2.5 py-1 font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                        >
                          {busyDeleteId === item.budget.id
                            ? 'Deleting...'
                            : 'Confirm'}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Savings Goals Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Savings Goals
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {scopeType === 'group'
                ? `Shared savings targets for ${activeMembership?.groupName}.`
                : 'Personal savings milestones with required monthly pace calculation.'}
            </p>
          </div>
          {canWriteGoals && (
            <button
              type="button"
              onClick={() => {
                setEditingGoal(null);
                setGoalModalOpen(true);
              }}
              className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-700" />
              Add goal
            </button>
          )}
        </div>

        {loadingScopeData ? (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-40 animate-pulse rounded-lg border border-slate-200 bg-slate-50"
              />
            ))}
          </div>
        ) : evaluatedGoals.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
            <p className="text-sm font-medium text-slate-800">
              No savings goals created for {scopeLabel} yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Track emergency reserves, education funds, or family travel milestones
              with transparent monthly pace targets.
            </p>
            {canWriteGoals && (
              <button
                type="button"
                onClick={() => {
                  setEditingGoal(null);
                  setGoalModalOpen(true);
                }}
                className="mt-4 inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Target className="h-3.5 w-3.5" />
                Create first goal
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {evaluatedGoals.map((item) => {
              const meta = goalStatusMeta(item.computedStatus);
              const isConfirmingDelete = confirmDeleteGoalId === item.goal.id;
              const ownerDisplay =
                item.goal.scopeType === 'group'
                  ? `${activeMembership?.groupName ?? 'Group'} · Created by ${item.goal.ownerName}`
                  : `Personal · ${item.goal.ownerName}`;

              return (
                <article
                  key={item.goal.id}
                  className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {item.goal.name}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {ownerDisplay} ·{' '}
                          <span className={`font-semibold ${meta.textClass}`}>
                            {meta.label}
                          </span>
                        </p>
                      </div>

                      {canWriteGoals && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${item.goal.name}`}
                            onClick={() => {
                              setEditingGoal(item.goal);
                              setGoalModalOpen(true);
                            }}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {canDeleteGoal(item.goal) && (
                            <button
                              type="button"
                              aria-label={`Delete ${item.goal.name}`}
                              onClick={() =>
                                setConfirmDeleteGoalId(
                                  isConfirmingDelete ? null : item.goal.id
                                )
                              }
                              className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Goal Numbers */}
                    <div className="mt-3 grid grid-cols-3 gap-2 border-y border-slate-100 py-2.5 text-xs">
                      <div>
                        <span className="block text-[11px] text-slate-500">
                          Saved so far
                        </span>
                        <span className="tabular-figure mt-0.5 block font-semibold text-slate-900">
                          {formatMinorINR(
                            item.goal.currentMinor,
                            settings.numberingStyle
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500">
                          Target amount
                        </span>
                        <span className="tabular-figure mt-0.5 block font-semibold text-slate-900">
                          {formatMinorINR(
                            item.goal.targetMinor,
                            settings.numberingStyle
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500">
                          Remaining
                        </span>
                        <span className="tabular-figure mt-0.5 block font-semibold text-slate-900">
                          {formatMinorINR(
                            item.remainingMinor,
                            settings.numberingStyle
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Calendar className="h-3.5 w-3.5" />
                          Target {item.goal.targetDate}
                        </span>
                        <span
                          className={`tabular-figure font-semibold ${meta.textClass}`}
                        >
                          {item.percentComplete}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${meta.barClass}`}
                          style={{ width: `${item.percentComplete}%` }}
                        />
                      </div>
                    </div>

                    {/* Pace breakdown */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span>
                        Planned:{' '}
                        <strong className="tabular-figure font-semibold text-slate-800">
                          {formatMinorINR(
                            item.goal.monthlyContributionMinor,
                            settings.numberingStyle
                          )}
                          /mo
                        </strong>
                      </span>
                      {item.remainingMinor > 0 && item.computedStatus !== 'paused' && (
                        <span>
                          Required pace:{' '}
                          <strong className="tabular-figure font-semibold text-slate-800">
                            {formatMinorINR(
                              item.requiredMonthlyMinor,
                              settings.numberingStyle
                            )}
                            /mo
                          </strong>
                        </span>
                      )}
                    </div>

                    {item.goal.notes && (
                      <p className="mt-2 text-[11px] text-slate-500">
                        Note: {item.goal.notes}
                      </p>
                    )}
                  </div>

                  {/* Quick Progress Action or Delete Confirmation */}
                  <div className="mt-3 pt-2">
                    {isConfirmingDelete ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs">
                        <span className="text-rose-900">Delete this goal?</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGoalId(null)}
                            className="font-medium text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyDeleteId === item.goal.id}
                            onClick={() => void handleDeleteGoal(item.goal)}
                            className="rounded bg-rose-700 px-2.5 py-1 font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                          >
                            {busyDeleteId === item.goal.id
                              ? 'Deleting...'
                              : 'Confirm'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      canWriteGoals && (
                        <button
                          type="button"
                          onClick={() => setProgressGoal(item.goal)}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-emerald-600 hover:bg-emerald-50/50 hover:text-emerald-900"
                        >
                          Update saved progress
                        </button>
                      )
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Modals */}
      <BudgetFormModal
        isOpen={budgetModalOpen}
        onClose={() => {
          setBudgetModalOpen(false);
          setEditingBudget(null);
        }}
        scopeLabel={scopeLabel}
        defaultWarningThreshold={settings.budgetWarningThreshold}
        existingBudgets={budgets}
        editingBudget={editingBudget}
        onSubmit={handleSaveBudget}
      />

      <GoalFormModal
        isOpen={goalModalOpen}
        onClose={() => {
          setGoalModalOpen(false);
          setEditingGoal(null);
        }}
        scopeLabel={scopeLabel}
        editingGoal={editingGoal}
        onSubmit={handleSaveGoal}
      />

      <GoalProgressModal
        isOpen={Boolean(progressGoal)}
        onClose={() => setProgressGoal(null)}
        goal={progressGoal}
        numberingStyle={settings.numberingStyle}
        onUpdateProgress={handleQuickProgressUpdate}
      />
    </div>
  );
}
