import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Settings,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useDemoSession } from '../context/DemoSessionContext';
import {
  createGroup,
  createGroupInvitation,
  deleteSharedGroupExpense,
  joinGroupWithInvitation,
  leaveGroup,
  removeGroupMember,
  revokeGroupInvitation,
  subscribeGroupDetails,
  subscribeGroupExpenses,
  subscribeGroupMembers,
  subscribeOwnerGroupInvitations,
  updateGroupSettings,
  updateMemberRole,
} from '../firebase/groupService';
import type {
  AppSettings,
  ExpenseGroup,
  GroupInvitation,
  GroupMemberRecord,
  SharedGroupExpense,
  UserGroupMembership,
  ViewStatus,
} from '../types/finance';
import { formatDisplayDate } from '../utils/format';
import {
  computeGroupAnalytics,
  createDefaultGroupFilters,
  type GroupAnalyticsFilterState,
} from '../utils/groupAnalytics';
import {
  buildInviteShareLink,
  canEditSharedExpense,
  canLeaveGroup,
  canManageGroup,
  canWriteGroupExpenses,
  getRoleLabel,
  type GroupFormInput,
} from '../utils/groupValidation';
import { formatMinorINR } from '../utils/money';
import { CategoryBreakdownChart } from '../components/charts/CategoryBreakdownChart';
import { PersonalTrendChart } from '../components/charts/PersonalTrendChart';
import { GroupAnalyticsFilters } from '../components/groups/GroupAnalyticsFilters';
import { GroupBudgetStatusCard } from '../components/groups/GroupBudgetStatusCard';
import { GroupInsightsPanel } from '../components/groups/GroupInsightsPanel';
import { GroupLeaderboard } from '../components/groups/GroupLeaderboard';
import {
  GroupEditorModal,
  InviteMemberModal,
  JoinGroupModal,
} from '../components/groups/GroupModals';
import { MetricCard } from '../components/ui/MetricCard';
import { PageHeader } from '../components/ui/PageHeader';
import { SignInCard } from '../components/ui/SignInCard';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '../components/ui/StateFeedback';

interface FamilyHubPageProps {
  user: {
    uid: string;
    email: string | null;
    emailVerified: boolean;
  } | null;
  authReady: boolean;
  settings: AppSettings;
  memberships: UserGroupMembership[];
  membershipsLoading: boolean;
  viewStatusOverride: ViewStatus;
  pendingInviteToken: string | null;
  onClearPendingInviteToken: () => void;
  onOpenAddSharedExpense: (groupId: string) => void;
  onEditSharedExpense: (expense: SharedGroupExpense, groupName: string) => void;
}

const MEMBER_BAR_COLORS = [
  'bg-emerald-300',
  'bg-teal-400',
  'bg-slate-300',
  'bg-amber-200',
  'bg-sky-300',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function FamilyHubPage({
  user,
  authReady,
  settings,
  memberships,
  membershipsLoading,
  viewStatusOverride,
  pendingInviteToken,
  onClearPendingInviteToken,
  onOpenAddSharedExpense,
  onEditSharedExpense,
}: FamilyHubPageProps) {
  const demo = useDemoSession();
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<ExpenseGroup | null>(null);
  const [members, setMembers] = useState<GroupMemberRecord[]>([]);
  const [groupExpenses, setGroupExpenses] = useState<SharedGroupExpense[]>([]);
  const [invitations, setInvitations] = useState<GroupInvitation[]>([]);
  const [groupLoading, setGroupLoading] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [analyticsFilters, setAnalyticsFilters] =
    useState<GroupAnalyticsFilterState>(() => createDefaultGroupFilters());
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmRemoveMemberId, setConfirmRemoveMemberId] = useState<string | null>(
    null
  );
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(
    null
  );
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [joinModalOpen, setJoinModalOpen] = useState(false);

  // Auto-select first membership when memberships load or change
  useEffect(() => {
    if (memberships.length === 0) {
      setSelectedGroupId(null);
      return;
    }
    if (
      !selectedGroupId ||
      !memberships.some((m) => m.groupId === selectedGroupId)
    ) {
      setSelectedGroupId(memberships[0].groupId);
    }
  }, [memberships, selectedGroupId]);

  // Open Join modal automatically when arriving via an invite link (#/family-hub?invite=...)
  useEffect(() => {
    if (user && pendingInviteToken) {
      setJoinModalOpen(true);
    }
  }, [user, pendingInviteToken]);

  const activeMembership = useMemo(
    () => memberships.find((m) => m.groupId === selectedGroupId) ?? null,
    [memberships, selectedGroupId]
  );

  // Reset per-group UI state only when the selected group changes
  useEffect(() => {
    setAnalyticsFilters(createDefaultGroupFilters());
    setConfirmLeave(false);
  }, [selectedGroupId]);

  // Subscribe to selected group's details, members, shared expenses, and owner invites
  useEffect(() => {
    if (!user || !selectedGroupId) {
      setActiveGroup(null);
      setMembers([]);
      setGroupExpenses([]);
      setInvitations([]);
      setGroupLoading(false);
      setGroupError(null);
      return;
    }

    if (demo.isDemoActive && demo.workspace) {
      setActiveGroup(demo.workspace.groups[selectedGroupId] ?? null);
      setMembers(demo.workspace.membersByGroup[selectedGroupId] ?? []);
      setGroupExpenses(demo.workspace.groupExpensesByGroup[selectedGroupId] ?? []);
      setInvitations(
        activeMembership?.role === 'owner'
          ? demo.workspace.invitationsByGroup[selectedGroupId] ?? []
          : []
      );
      setGroupLoading(false);
      setGroupError(demo.demoError);
      return;
    }

    setGroupLoading(true);
    setGroupError(null);

    const handleErr = (error: Error) => {
      setGroupError(error.message);
      setGroupLoading(false);
    };

    const unsubGroup = subscribeGroupDetails(
      selectedGroupId,
      (group) => {
        setActiveGroup(group);
        setGroupLoading(false);
      },
      handleErr
    );

    const unsubMembers = subscribeGroupMembers(
      selectedGroupId,
      (list) => setMembers(list),
      handleErr
    );

    const unsubExpenses = subscribeGroupExpenses(
      selectedGroupId,
      (list) => setGroupExpenses(list),
      handleErr
    );

    let unsubInvites: (() => void) | null = null;
    if (activeMembership?.role === 'owner') {
      unsubInvites = subscribeOwnerGroupInvitations(
        user.uid,
        selectedGroupId,
        (list) => setInvitations(list),
        handleErr
      );
    } else {
      setInvitations([]);
    }

    return () => {
      unsubGroup();
      unsubMembers();
      unsubExpenses();
      if (unsubInvites) unsubInvites();
    };
  }, [
    user?.uid,
    selectedGroupId,
    activeMembership?.role,
    demo.isDemoActive,
    demo.workspace,
    demo.demoError,
  ]);

  const callerMemberRecord = useMemo(
    () => members.find((m) => m.userId === user?.uid) ?? null,
    [members, user?.uid]
  );

  const callerRole = callerMemberRecord?.role ?? activeMembership?.role ?? null;
  const isOwner = canManageGroup(callerRole);
  const canPostExpense = canWriteGroupExpenses(callerRole);

  // Deterministic Phase 4 Group Analytics Engine (strictly group-shared records)
  const analytics = useMemo(() => {
    if (!activeGroup) return null;
    return computeGroupAnalytics({
      group: activeGroup,
      members,
      expenses: groupExpenses,
      filter: analyticsFilters,
      warningThresholdPercent: settings.budgetWarningThreshold,
      numberingStyle: settings.numberingStyle,
    });
  }, [
    activeGroup,
    members,
    groupExpenses,
    analyticsFilters,
    settings.budgetWarningThreshold,
    settings.numberingStyle,
  ]);

  const hasCustomFilters =
    analyticsFilters.periodPreset !== 'current_month' ||
    analyticsFilters.category !== 'all' ||
    analyticsFilters.memberId !== 'all';

  const memberSpendLookup = useMemo(() => {
    const map = new Map<string, { totalMinor: number; count: number; sharePercent: number }>();
    if (!analytics) return map;
    for (const entry of analytics.leaderboard) {
      map.set(entry.userId, {
        totalMinor: entry.totalMinor,
        count: entry.expenseCount,
        sharePercent: entry.sharePercent,
      });
    }
    return map;
  }, [analytics]);

  // Handlers
  const handleCreateGroup = async (input: GroupFormInput) => {
    if (!user) return;
    setActionError(null);
    if (demo.isDemoActive) {
      const newId = demo.createDemoGroup(input);
      setSelectedGroupId(newId);
      return;
    }
    const newId = await createGroup(user.uid, settings.displayName, input);
    setSelectedGroupId(newId);
  };

  const handleUpdateGroup = async (input: GroupFormInput) => {
    if (!activeGroup) return;
    setActionError(null);
    if (demo.isDemoActive) {
      demo.updateDemoGroupSettings(activeGroup.id, input);
      return;
    }
    await updateGroupSettings(activeGroup.id, members, input);
  };

  const handleJoinGroup = async (token: string) => {
    if (!user) return;
    setActionError(null);
    if (demo.isDemoActive) {
      throw new Error(
        'Joining external groups via invite token requires signing in with a real account. Exit Demo Mode to join a real group.'
      );
    }
    const joined = await joinGroupWithInvitation(
      {
        uid: user.uid,
        displayName: settings.displayName,
        email: user.email,
        emailVerified: user.emailVerified,
        alreadyMemberGroupIds: memberships.map((m) => m.groupId),
      },
      token
    );
    setSelectedGroupId(joined.groupId);
    onClearPendingInviteToken();
  };

  const handleRoleChange = async (
    targetUserId: string,
    nextRole: 'member' | 'viewer'
  ) => {
    if (!activeGroup) return;
    setActionError(null);
    try {
      if (demo.isDemoActive) {
        demo.updateDemoMemberRole(activeGroup.id, targetUserId, nextRole);
        return;
      }
      await updateMemberRole(activeGroup.id, targetUserId, nextRole, {
        name: activeGroup.name,
        kind: activeGroup.kind,
      });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to update member role.'
      );
    }
  };

  const handleRemoveMember = async (targetUserId: string) => {
    if (!activeGroup) return;
    setActionError(null);
    try {
      if (demo.isDemoActive) {
        demo.removeDemoMember(activeGroup.id, targetUserId);
        setConfirmRemoveMemberId(null);
        return;
      }
      await removeGroupMember(activeGroup.id, targetUserId);
      setConfirmRemoveMemberId(null);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to remove member.'
      );
    }
  };

  const handleLeaveGroup = async () => {
    if (!user || !activeGroup) return;
    setActionError(null);
    try {
      if (demo.isDemoActive) {
        demo.leaveDemoGroup(activeGroup.id);
        setConfirmLeave(false);
        return;
      }
      await leaveGroup(user.uid, activeGroup.id);
      setConfirmLeave(false);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to leave group.'
      );
    }
  };

  const handleDeleteSharedExpense = async (expenseId: string) => {
    if (!activeGroup) return;
    setActionError(null);
    try {
      if (demo.isDemoActive) {
        demo.deleteDemoSharedExpense(activeGroup.id, expenseId);
        setConfirmDeleteExpenseId(null);
        return;
      }
      await deleteSharedGroupExpense(activeGroup.id, expenseId);
      setConfirmDeleteExpenseId(null);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to delete shared expense.'
      );
    }
  };

  const handleRevokeInvite = async (token: string) => {
    setActionError(null);
    try {
      if (demo.isDemoActive) {
        if (activeGroup) {
          demo.revokeDemoInvitation(activeGroup.id, token);
        }
        return;
      }
      await revokeGroupInvitation(token);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to revoke invitation.'
      );
    }
  };

  const handleCopyInviteLink = async (token: string) => {
    try {
      await navigator.clipboard.writeText(buildInviteShareLink(token));
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken(null), 2200);
    } catch {
      // Clipboard unsupported
    }
  };

  const handleResetFilters = () => {
    setAnalyticsFilters(createDefaultGroupFilters());
  };

  const isLoading =
    !authReady ||
    viewStatusOverride === 'loading' ||
    (Boolean(user) && membershipsLoading);

  const effectiveError =
    viewStatusOverride === 'error'
      ? 'Preview error state is active in Settings. Switch back to Normal in Settings.'
      : groupError;

  // Prepare MetricCard copy safely when analytics is ready
  const periodDeltaSummary = useMemo(() => {
    if (!analytics) return { context: '—', tone: 'default' as const };
    if (analytics.previousPeriodTotalMinor === 0) {
      return {
        context:
          analytics.transactionCount > 0
            ? `${analytics.transactionCount} ${
                analytics.transactionCount === 1 ? 'entry' : 'entries'
              } · No prior baseline`
            : `No entries in ${analytics.currentWindow.shortLabel}`,
        tone: 'default' as const,
      };
    }
    const pct = analytics.periodChangePercent ?? 0;
    const sign = analytics.periodChangeMinor > 0 ? '+' : '';
    const tone =
      pct >= 5
        ? ('caution' as const)
        : pct <= -5
        ? ('positive' as const)
        : ('default' as const);
    return {
      context: `${sign}${pct}% (${sign}${formatMinorINR(
        analytics.periodChangeMinor,
        settings.numberingStyle
      )}) vs ${analytics.previousWindow.shortLabel}`,
      tone,
    };
  }, [analytics, settings.numberingStyle]);

  return (
    <div className="space-y-7">
      <PageHeader
        title="Family Hub"
        subtitle="Shared expenditure analytics, member spending leaderboard, deterministic group insights, and role-based household management."
        actions={
          user ? (
            <>
              <button
                type="button"
                onClick={() => setJoinModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Join Group</span>
              </button>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create Group</span>
              </button>
            </>
          ) : undefined
        }
      />

      {isLoading && <LoadingSkeleton variant="dashboard" />}

      {!isLoading && !user && (
        <SignInCard
          title="Sign in to access Family Hub"
          description="Create or join private family households and friends groups with shared expenditure analytics and role-based permissions enforced in Firestore."
        />
      )}

      {!isLoading && user && effectiveError && (
        <ErrorState
          title="Unable to load group workspace"
          message={effectiveError}
        />
      )}

      {!isLoading && user && !effectiveError && memberships.length === 0 && (
        <div className="bg-white border border-slate-200/90 rounded-xl px-6 py-12 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0D6E52]/10 text-[#0D6E52]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-slate-900">
              You are not in any groups yet
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Start a family household or friends circle as its Owner, or paste an
              invitation code shared by someone else.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create a Group</span>
            </button>
            <button
              type="button"
              onClick={() => setJoinModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
              <span>Join with Invite Code</span>
            </button>
          </div>
        </div>
      )}

      {!isLoading && user && !effectiveError && memberships.length > 0 && (
        <>
          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
            >
              {actionError}
            </div>
          )}

          {/* Group Switcher */}
          {memberships.length > 1 && (
            <div
              role="group"
              aria-label="Your groups"
              className="flex flex-wrap items-center gap-2"
            >
              {memberships.map((m) => (
                <button
                  key={m.groupId}
                  type="button"
                  onClick={() => setSelectedGroupId(m.groupId)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    selectedGroupId === m.groupId
                      ? 'bg-[#132238] text-white border-[#132238]'
                      : 'bg-white text-slate-700 border-slate-200/90 hover:border-slate-300'
                  }`}
                >
                  {m.groupName} · {getRoleLabel(m.role)}
                </button>
              ))}
            </div>
          )}

          {groupLoading || !activeGroup || !analytics ? (
            <LoadingSkeleton variant="dashboard" />
          ) : (
            <>
              {/* Visually Distinctive Forest-Slate Group Anchor Band */}
              <section
                aria-label="Active group overview"
                className="bg-[#0F2C24] text-white rounded-xl p-6 sm:p-7 space-y-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
                  <div>
                    <p className="text-xs font-medium text-emerald-300">
                      {activeGroup.kind} · Your role:{' '}
                      {callerRole ? getRoleLabel(callerRole) : 'Member'}
                    </p>
                    <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">
                      {activeGroup.name}
                    </h2>
                    <p className="mt-1 text-xs text-emerald-100/80">
                      {members.length}{' '}
                      {members.length === 1 ? 'member' : 'members'}
                      {activeGroup.description ? ` · ${activeGroup.description}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {canPostExpense && (
                      <button
                        type="button"
                        onClick={() => onOpenAddSharedExpense(activeGroup.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F2C24] bg-emerald-300 hover:bg-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add Shared Expense</span>
                      </button>
                    )}

                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => setInviteModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F2C24] bg-white hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Invite Member</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSettingsModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Group Settings</span>
                        </button>
                      </>
                    )}

                    {canLeaveGroup(callerRole) &&
                      (confirmLeave ? (
                        <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-lg px-3 py-1.5 text-xs">
                          <span>Leave group?</span>
                          <button
                            type="button"
                            onClick={() => void handleLeaveGroup()}
                            className="font-semibold text-red-200 hover:underline cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmLeave(false)}
                            className="text-emerald-100 hover:underline cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmLeave(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Leave Group</span>
                        </button>
                      ))}
                  </div>
                </div>

                {/* Period Pool Totals & Proportional Member Contribution Strip */}
                <div className="pt-5 border-t border-white/10 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-5">
                    <div>
                      <p className="text-xs text-emerald-200/80">
                        Shared Spend ({analytics.currentWindow.shortLabel})
                      </p>
                      <p className="mt-1 text-xl sm:text-2xl font-semibold tabular-figure text-white">
                        {formatMinorINR(
                          analytics.totalSharedMinor,
                          settings.numberingStyle
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-emerald-200/80">Monthly Pool Target</p>
                      <p className="mt-1 text-xl sm:text-2xl font-semibold tabular-figure text-emerald-100">
                        {activeGroup.monthlyPoolTargetMinor > 0
                          ? formatMinorINR(
                              activeGroup.monthlyPoolTargetMinor,
                              settings.numberingStyle
                            )
                          : 'Not set'}
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <p className="text-xs text-emerald-200/80">
                        {analytics.budgetStatus
                          ? 'Period Budget Utilization'
                          : 'Period Shared Entries'}
                      </p>
                      <p className="mt-1 text-xl sm:text-2xl font-semibold tabular-figure text-emerald-300">
                        {analytics.budgetStatus
                          ? `${analytics.budgetStatus.utilizationPercent}%`
                          : analytics.transactionCount}
                      </p>
                    </div>
                  </div>

                  {analytics.totalSharedMinor > 0 && (
                    <div>
                      <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden flex">
                        {analytics.leaderboard
                          .filter((m) => m.totalMinor > 0)
                          .map((m, idx) => (
                            <div
                              key={m.userId}
                              className={`${
                                MEMBER_BAR_COLORS[idx % MEMBER_BAR_COLORS.length]
                              } h-full border-r border-[#0F2C24] last:border-r-0`}
                              style={{ width: `${Math.max(m.sharePercent, 3)}%` }}
                              title={`${m.displayName}: ${m.sharePercent}%`}
                            />
                          ))}
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-emerald-100/90">
                        {analytics.leaderboard.map((m, idx) => (
                          <span key={m.userId} className="inline-flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-xs ${
                                MEMBER_BAR_COLORS[idx % MEMBER_BAR_COLORS.length]
                              }`}
                              aria-hidden="true"
                            />
                            <span>
                              {m.displayName}{' '}
                              <span className="tabular-figure text-emerald-200/80">
                                ({m.sharePercent}%)
                              </span>
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Phase 4 Filters Bar */}
              <GroupAnalyticsFilters
                filters={analyticsFilters}
                members={members}
                currentWindow={analytics.currentWindow}
                previousWindow={analytics.previousWindow}
                dateWindowError={analytics.dateWindowError}
                hasCustomFilters={hasCustomFilters}
                onChange={setAnalyticsFilters}
                onReset={handleResetFilters}
              />

              {/* Phase 4 Primary KPI Row */}
              <section
                aria-label="Group expenditure summary metrics"
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
              >
                <MetricCard
                  label="Total Shared Expenditure"
                  subtext={analytics.currentWindow.shortLabel}
                  value={formatMinorINR(
                    analytics.totalSharedMinor,
                    settings.numberingStyle
                  )}
                  context={periodDeltaSummary.context}
                  tone={periodDeltaSummary.tone}
                />

                <MetricCard
                  label="Highest-Spending Member"
                  subtext={
                    analytics.highestSpendingMember
                      ? `${analytics.highestSpendingMember.sharePercent}% share`
                      : undefined
                  }
                  value={
                    analytics.highestSpendingMember
                      ? analytics.highestSpendingMember.displayName
                      : 'No spend yet'
                  }
                  context={
                    analytics.highestSpendingMember
                      ? `${formatMinorINR(
                          analytics.highestSpendingMember.totalMinor,
                          settings.numberingStyle
                        )} across ${analytics.highestSpendingMember.expenseCount} ${
                          analytics.highestSpendingMember.expenseCount === 1
                            ? 'entry'
                            : 'entries'
                        }`
                      : 'Shared group entries only'
                  }
                />

                <MetricCard
                  label="Highest-Spending Category"
                  subtext={
                    analytics.highestSpendingCategory
                      ? `${analytics.highestSpendingCategory.sharePercent}% share`
                      : undefined
                  }
                  value={
                    analytics.highestSpendingCategory
                      ? analytics.highestSpendingCategory.category
                      : 'No spend yet'
                  }
                  context={
                    analytics.highestSpendingCategory
                      ? `${formatMinorINR(
                          analytics.highestSpendingCategory.amountMinor,
                          settings.numberingStyle
                        )} across ${analytics.highestSpendingCategory.count} ${
                          analytics.highestSpendingCategory.count === 1
                            ? 'entry'
                            : 'entries'
                        }`
                      : 'Add shared expenses to see breakdown'
                  }
                />

                {analytics.budgetStatus ? (
                  <MetricCard
                    label="Group Budget Status"
                    subtext={
                      analytics.budgetStatus.isProrated
                        ? `${analytics.budgetStatus.periodDays}d prorated`
                        : 'Monthly target'
                    }
                    value={`${analytics.budgetStatus.utilizationPercent}%`}
                    context={
                      analytics.budgetStatus.overageMinor > 0
                        ? `Exceeded by ${formatMinorINR(
                            analytics.budgetStatus.overageMinor,
                            settings.numberingStyle
                          )}`
                        : `${formatMinorINR(
                            analytics.budgetStatus.remainingMinor,
                            settings.numberingStyle
                          )} remaining`
                    }
                    tone={
                      analytics.budgetStatus.status === 'exceeded'
                        ? 'negative'
                        : analytics.budgetStatus.status === 'approaching'
                        ? 'caution'
                        : 'positive'
                    }
                  />
                ) : (
                  <MetricCard
                    label="Average Shared Entry"
                    subtext={`${analytics.transactionCount} entries`}
                    value={formatMinorINR(
                      analytics.averageExpenseMinor,
                      settings.numberingStyle
                    )}
                    context={
                      analytics.transactionCount > 0
                        ? `Mean ticket size in ${analytics.currentWindow.shortLabel}`
                        : 'No group budget target configured'
                    }
                  />
                )}
              </section>

              {/* Group Budget Status & Deterministic Insights Row */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5">
                  <GroupBudgetStatusCard
                    budgetStatus={analytics.budgetStatus}
                    numberingStyle={settings.numberingStyle}
                    isOwner={isOwner}
                    periodLabel={analytics.currentWindow.label}
                    onOpenSettings={() => setSettingsModalOpen(true)}
                  />
                </div>
                <div className="lg:col-span-7">
                  <GroupInsightsPanel
                    insights={analytics.insights}
                    periodLabel={analytics.currentWindow.label}
                  />
                </div>
              </section>

              {/* Analytics Charts Row: Monthly Trends & Category-Wise Breakdown */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6">
                  <div className="mb-4">
                    <h3 className="text-base font-semibold text-slate-900">
                      Shared Spending Trends
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Trailing 6-month monthly and 14-day daily shared totals
                      {analyticsFilters.category !== 'all'
                        ? ` · ${analyticsFilters.category}`
                        : ''}
                      {analyticsFilters.memberId !== 'all'
                        ? ` · ${
                            members.find(
                              (m) => m.userId === analyticsFilters.memberId
                            )?.displayName ?? 'Filtered member'
                          }`
                        : ''}
                    </p>
                  </div>
                  <PersonalTrendChart
                    dailyTrends={analytics.dailyTrends}
                    monthlyTrends={analytics.monthlyTrends}
                    numberingStyle={settings.numberingStyle}
                    initialMode="monthly"
                    scopeDescription="shared group spending"
                  />
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6">
                  <div className="mb-4">
                    <h3 className="text-base font-semibold text-slate-900">
                      Category-Wise Breakdown
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Shared expenses in {analytics.currentWindow.shortLabel} compared
                      with {analytics.previousWindow.shortLabel}
                    </p>
                  </div>

                  {analytics.categoryBreakdown.length === 0 ? (
                    <EmptyState
                      title="No category data in this period"
                      description="Record shared group expenses or widen the date filter to view category shares."
                      actionLabel={
                        hasCustomFilters
                          ? 'Reset Filters'
                          : canPostExpense
                          ? 'Add Shared Expense'
                          : undefined
                      }
                      onAction={
                        hasCustomFilters
                          ? handleResetFilters
                          : canPostExpense
                          ? () => onOpenAddSharedExpense(activeGroup.id)
                          : undefined
                      }
                    />
                  ) : (
                    <CategoryBreakdownChart
                      items={analytics.categoryBreakdown.map((item) => ({
                        category: item.category,
                        amount: item.amountMinor,
                        sharePercent: item.sharePercent,
                        momDeltaPercent:
                          item.changePercent !== null
                            ? item.changePercent
                            : undefined,
                        scopeLabel: `${item.count} ${
                          item.count === 1 ? 'entry' : 'entries'
                        }`,
                      }))}
                      numberingStyle={settings.numberingStyle}
                      isMinorUnits
                      comparisonLabel={analytics.previousWindow.shortLabel}
                    />
                  )}
                </div>
              </section>

              {/* Phase 4 Spending Leaderboard */}
              <GroupLeaderboard
                entries={analytics.leaderboard}
                currentUserId={user.uid}
                selectedMemberId={analyticsFilters.memberId}
                currentPeriodLabel={analytics.currentWindow.label}
                previousPeriodShortLabel={analytics.previousWindow.shortLabel}
                numberingStyle={settings.numberingStyle}
                onSelectMember={(memberId) =>
                  setAnalyticsFilters((prev) => ({ ...prev, memberId }))
                }
              />

              {/* Main 2-Column Group Workspace: Member Roles/Invites + Recent Shared Transactions */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Column: Members & Owner Invitations */}
                <div className="lg:col-span-5 space-y-5">
                  {/* Members & Role Management */}
                  <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">
                          Group Members & Permissions
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {isOwner
                            ? 'Manage Member and Viewer permissions · Click a name to filter'
                            : 'Click any member to filter shared analytics & ledger'}
                        </p>
                      </div>
                      <Users className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    </div>

                    <div className="divide-y divide-slate-100">
                      {members.map((member) => {
                        const isSelf = member.userId === user.uid;
                        const isSelected = analyticsFilters.memberId === member.userId;
                        const isConfirmingRemove =
                          confirmRemoveMemberId === member.userId;
                        const periodStats = memberSpendLookup.get(member.userId);

                        return (
                          <div
                            key={member.userId}
                            className={`px-5 py-3.5 space-y-2.5 transition-colors ${
                              isSelected ? 'bg-[#0D6E52]/6' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <button
                                type="button"
                                onClick={() =>
                                  setAnalyticsFilters((prev) => ({
                                    ...prev,
                                    memberId: isSelected ? 'all' : member.userId,
                                  }))
                                }
                                className="flex items-start gap-3 text-left min-w-0 cursor-pointer"
                              >
                                <span
                                  className="h-8 w-8 rounded-full bg-[#132238] text-white flex items-center justify-center text-xs font-semibold shrink-0"
                                  aria-hidden="true"
                                >
                                  {getInitials(member.displayName)}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-slate-900 truncate">
                                    {member.displayName}
                                    {isSelf ? ' (You)' : ''}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {getRoleLabel(member.role)} ·{' '}
                                    {periodStats?.count ?? 0}{' '}
                                    {periodStats?.count === 1 ? 'entry' : 'entries'} in{' '}
                                    {analytics.currentWindow.shortLabel}
                                  </p>
                                </div>
                              </button>

                              <p className="text-sm font-semibold text-slate-900 tabular-figure whitespace-nowrap shrink-0">
                                {formatMinorINR(
                                  periodStats?.totalMinor ?? 0,
                                  settings.numberingStyle
                                )}
                              </p>
                            </div>

                            {/* Owner-only role control for non-owner members */}
                            {isOwner && !isSelf && member.role !== 'owner' && (
                              <div className="pl-11 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <label
                                    htmlFor={`role-${member.userId}`}
                                    className="text-[11px] text-slate-500"
                                  >
                                    Role:
                                  </label>
                                  <select
                                    id={`role-${member.userId}`}
                                    value={member.role}
                                    onChange={(e) =>
                                      void handleRoleChange(
                                        member.userId,
                                        e.target.value as 'member' | 'viewer'
                                      )
                                    }
                                    className="h-7 px-2 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:border-[#0D6E52]"
                                  >
                                    <option value="member">Member</option>
                                    <option value="viewer">Viewer</option>
                                  </select>
                                </div>

                                {isConfirmingRemove ? (
                                  <div className="inline-flex items-center gap-2 text-xs">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleRemoveMember(member.userId)
                                      }
                                      className="font-medium text-red-700 hover:underline cursor-pointer"
                                    >
                                      Confirm remove
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRemoveMemberId(null)}
                                      className="text-slate-500 hover:underline cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmRemoveMemberId(member.userId)
                                    }
                                    className="text-xs text-red-700 hover:underline cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-600">
                      <Lock
                        className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <p className="leading-relaxed">
                        Private personal expenses belong strictly to their owner and
                        are never included in group totals, rankings, or insights.
                      </p>
                    </div>
                  </div>

                  {/* Owner-Only Invitations Panel */}
                  {isOwner && (
                    <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            Group Invitations
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Expiring secure codes issued by you
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInviteModalOpen(true)}
                          className="text-xs font-medium text-[#0D6E52] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          + New Invite
                        </button>
                      </div>

                      {invitations.length === 0 ? (
                        <div className="px-5 py-6 text-center text-xs text-slate-500">
                          No invitations generated for this group yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {invitations.slice(0, 6).map((invite) => {
                            const isExpired =
                              new Date(invite.expiresAt).getTime() <= Date.now();
                            const statusText =
                              invite.status === 'revoked'
                                ? 'Revoked'
                                : invite.status === 'redeemed'
                                ? 'Redeemed'
                                : isExpired
                                ? 'Expired'
                                : 'Active';
                            const statusTone =
                              statusText === 'Active'
                                ? 'text-emerald-700'
                                : statusText === 'Expired'
                                ? 'text-amber-700'
                                : 'text-slate-500';

                            return (
                              <div key={invite.token} className="px-5 py-3.5 space-y-2">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-medium text-slate-900">
                                    {getRoleLabel(invite.role)} ·{' '}
                                    <span className={statusTone}>{statusText}</span>
                                  </span>
                                  <span className="text-slate-500 tabular-figure">
                                    {invite.usedCount}/{invite.maxUses} used
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {invite.invitedEmailLower
                                    ? `For ${invite.invitedEmailLower} · `
                                    : 'Link/Code invite · '}
                                  Expires{' '}
                                  {new Date(invite.expiresAt).toLocaleDateString(
                                    'en-IN',
                                    { day: '2-digit', month: 'short' }
                                  )}
                                </p>

                                {statusText === 'Active' && (
                                  <div className="flex items-center gap-3 pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyInviteLink(invite.token)
                                      }
                                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0D6E52] hover:underline cursor-pointer"
                                    >
                                      {copiedToken === invite.token ? (
                                        <>
                                          <Check className="h-3 w-3" aria-hidden="true" />
                                          <span>Link copied</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" aria-hidden="true" />
                                          <span>Copy link</span>
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleRevokeInvite(invite.token)
                                      }
                                      className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                                    >
                                      Revoke
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Column: Recent Shared Transactions (Honoring Active Phase 4 Filters) */}
                <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        Recent Shared Transactions
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {analytics.currentWindow.label}
                        {analyticsFilters.category !== 'all'
                          ? ` · ${analyticsFilters.category}`
                          : ''}
                        {analyticsFilters.memberId !== 'all'
                          ? ` · ${
                              members.find(
                                (m) => m.userId === analyticsFilters.memberId
                              )?.displayName ?? 'Member'
                            }`
                          : ''}{' '}
                        · {analytics.filteredExpenses.length}{' '}
                        {analytics.filteredExpenses.length === 1
                          ? 'entry'
                          : 'entries'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {hasCustomFilters && (
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="text-xs font-medium text-[#0D6E52] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Reset filters
                        </button>
                      )}
                      {canPostExpense ? (
                        <button
                          type="button"
                          onClick={() => onOpenAddSharedExpense(activeGroup.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Add Shared Expense</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">
                          Read-only (Viewer)
                        </span>
                      )}
                    </div>
                  </div>

                  {analytics.filteredExpenses.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        title={
                          hasCustomFilters
                            ? 'No shared expenses match the selected filters'
                            : `No shared expenses recorded in ${analytics.currentWindow.label}`
                        }
                        description={
                          hasCustomFilters
                            ? 'Try adjusting the date range, category, or member filter to view other recorded group expenses.'
                            : canPostExpense
                            ? 'Add an expense shared specifically with this group. Private personal expenses remain completely separate.'
                            : 'Shared expenses added by the group Owner or Members will appear here.'
                        }
                        actionLabel={
                          hasCustomFilters
                            ? 'Reset Filters'
                            : canPostExpense
                            ? 'Add Shared Expense'
                            : undefined
                        }
                        onAction={
                          hasCustomFilters
                            ? handleResetFilters
                            : canPostExpense
                            ? () => onOpenAddSharedExpense(activeGroup.id)
                            : undefined
                        }
                      />
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {analytics.filteredExpenses.map((expense) => {
                        const editable = canEditSharedExpense(
                          callerRole,
                          user.uid,
                          expense
                        );
                        const isConfirmingDel =
                          confirmDeleteExpenseId === expense.id;

                        return (
                          <div
                            key={expense.id}
                            className="px-6 py-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {expense.description}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                Added by{' '}
                                <span className="font-medium text-slate-700">
                                  {expense.ownerName}
                                </span>{' '}
                                · {expense.category} · {expense.paymentMethod}
                                {expense.merchant ? ` · ${expense.merchant}` : ''} ·{' '}
                                <span className="tabular-figure">
                                  {formatDisplayDate(expense.expenseDate)}
                                </span>
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <p className="text-sm font-semibold text-slate-900 tabular-figure whitespace-nowrap">
                                {formatMinorINR(
                                  expense.amountMinor,
                                  settings.numberingStyle
                                )}
                              </p>

                              {editable &&
                                (isConfirmingDel ? (
                                  <div className="inline-flex items-center gap-1.5 text-xs">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleDeleteSharedExpense(expense.id)
                                      }
                                      className="px-2 py-1 text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteExpenseId(null)
                                      }
                                      className="text-slate-500 hover:text-slate-900 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onEditSharedExpense(
                                          expense,
                                          activeGroup.name
                                        )
                                      }
                                      aria-label={`Edit ${expense.description}`}
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                    >
                                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteExpenseId(expense.id)
                                      }
                                      aria-label={`Delete ${expense.description}`}
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {/* Active-Group-Only Modals */}
          <GroupEditorModal
            isOpen={settingsModalOpen}
            onClose={() => setSettingsModalOpen(false)}
            editingGroup={activeGroup}
            onSaveGroup={handleUpdateGroup}
          />

          <InviteMemberModal
            isOpen={inviteModalOpen}
            onClose={() => setInviteModalOpen(false)}
            group={activeGroup}
            onCreateInvite={(options) => {
              if (demo.isDemoActive && activeGroup) {
                return Promise.resolve(
                  demo.createDemoInvitation(activeGroup, options)
                );
              }
              return createGroupInvitation(
                user.uid,
                settings.displayName,
                activeGroup!,
                options
              );
            }}
          />
        </>
      )}

      {/* Always-mounted Create & Join Modals for any authenticated user (including 0-group users) */}
      {user && (
        <>
          <GroupEditorModal
            isOpen={createModalOpen}
            onClose={() => setCreateModalOpen(false)}
            editingGroup={null}
            onSaveGroup={handleCreateGroup}
          />

          <JoinGroupModal
            isOpen={joinModalOpen}
            onClose={() => {
              setJoinModalOpen(false);
              onClearPendingInviteToken();
            }}
            initialToken={pendingInviteToken ?? ''}
            caller={{
              uid: user.uid,
              email: user.email,
              emailVerified: user.emailVerified,
              alreadyMemberGroupIds: memberships.map((m) => m.groupId),
            }}
            isLocalDemo={demo.isDemoActive}
            onJoinGroup={handleJoinGroup}
          />
        </>
      )}
    </div>
  );
}
