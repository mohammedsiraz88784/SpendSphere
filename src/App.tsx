import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { INITIAL_SETTINGS } from './data/illustrativeData';
import { AuthProvider, useAuth } from './context/AuthContext';
import { auth } from './firebase/config';
import {
  createPersonalExpense,
  deletePersonalExpense,
  ensureUserProfile,
  subscribePersonalExpenses,
  updatePersonalExpense,
  updateUserProfilePreferences,
} from './firebase/expenseService';
import {
  createSharedGroupExpense,
  subscribeUserMemberships,
  syncMemberDisplayNameAcrossGroups,
  updateSharedGroupExpense,
} from './firebase/groupService';
import type {
  AppSettings,
  ExpenseFormSubmitPayload,
  PersonalExpense,
  RouteId,
  SharedGroupExpense,
  UserGroupMembership,
  ViewStatus,
} from './types/finance';
import { extractInviteToken } from './utils/groupValidation';
import { AppShell } from './components/layout/AppShell';
import {
  ExpenseFormModal,
  type EditableExpenseTarget,
} from './components/layout/ExpenseFormModal';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { Modal } from './components/ui/Modal';
import { SignInCard } from './components/ui/SignInCard';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { BudgetsPage } from './pages/BudgetsPage';
import { DashboardPage } from './pages/DashboardPage';
import { FamilyHubPage } from './pages/FamilyHubPage';
import { SettingsPage } from './pages/SettingsPage';
import { SimulatorPage } from './pages/SimulatorPage';
import { TransactionsPage } from './pages/TransactionsPage';

const VALID_ROUTES: readonly RouteId[] = [
  'dashboard',
  'transactions',
  'family-hub',
  'analytics',
  'budgets',
  'simulator',
  'settings',
];

function parseHashLocation(): { route: RouteId; inviteToken: string | null } {
  const rawHash = window.location.hash.replace(/^#\/?/, '');
  const [routePart, queryPart] = rawHash.split('?');
  const parsedRoute = VALID_ROUTES.includes(routePart as RouteId)
    ? (routePart as RouteId)
    : 'dashboard';

  let inviteToken: string | null = null;
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    const rawInvite = params.get('invite');
    if (rawInvite) {
      inviteToken = extractInviteToken(rawInvite);
    }
  }

  if (!inviteToken && window.location.search) {
    const searchParams = new URLSearchParams(window.location.search);
    const rawInvite = searchParams.get('invite');
    if (rawInvite) {
      inviteToken = extractInviteToken(rawInvite);
    }
  }

  return {
    route: inviteToken ? 'family-hub' : parsedRoute,
    inviteToken,
  };
}

function formatFriendlyFirestoreError(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    if (parsed && typeof parsed.error === 'string') {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('quota')) {
        return 'Daily Firestore free-tier quota exceeded. Quota resets at midnight Pacific time.';
      }
      if (lower.includes('permission')) {
        return 'Firestore security rules denied this request. Check that you are signed in and have the required group role.';
      }
      return parsed.error;
    }
  } catch {
    // Fall through to raw message
  }
  return error.message || 'Unable to communicate with Firestore right now.';
}

function SpendSphereWorkspace() {
  const {
    user,
    userRevision,
    authReady,
    authBusy,
    authError,
    authNotice,
    signOutUser,
    resendVerificationEmail,
    refreshUserState,
    clearAuthMessages,
  } = useAuth();

  const initialLocation = useMemo(() => parseHashLocation(), []);
  const [activeRoute, setActiveRoute] = useState<RouteId>(initialLocation.route);
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(
    initialLocation.inviteToken
  );

  const [expenses, setExpenses] = useState<PersonalExpense[]>([]);
  const [memberships, setMemberships] = useState<UserGroupMembership[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [membershipsLoading, setMembershipsLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [viewStatusOverride, setViewStatusOverride] = useState<ViewStatus>('ready');

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<EditableExpenseTarget>(null);
  const [defaultExpenseGroupId, setDefaultExpenseGroupId] = useState<string | null>(
    null
  );

  useEffect(() => {
    const handleHashChange = () => {
      const parsed = parseHashLocation();
      setActiveRoute(parsed.route);
      if (parsed.inviteToken) {
        setPendingInviteToken(parsed.inviteToken);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const uid = user?.uid ?? null;

  // Automatically close auth modal once authenticated
  useEffect(() => {
    if (uid && authModalOpen) {
      setAuthModalOpen(false);
    }
  }, [uid, authModalOpen]);

  // Bootstrap owner profile & subscribe to owner-scoped personal expenses + group memberships
  useEffect(() => {
    if (!authReady) return;

    const activeFirebaseUser = auth.currentUser;
    if (!uid || !activeFirebaseUser) {
      setExpenses([]);
      setMemberships([]);
      setDataLoading(false);
      setMembershipsLoading(false);
      setDataError(null);
      return;
    }

    let cancelled = false;
    let unsubscribeExpenses: (() => void) | null = null;
    let unsubscribeMemberships: (() => void) | null = null;

    setDataLoading(true);
    setMembershipsLoading(true);
    setDataError(null);

    ensureUserProfile(activeFirebaseUser, INITIAL_SETTINGS)
      .then((profilePrefs) => {
        if (cancelled) return;
        setSettings((prev) => ({
          ...prev,
          displayName: profilePrefs.displayName,
          householdName: profilePrefs.householdName,
          numberingStyle: profilePrefs.numberingStyle,
          cycleStartDay: profilePrefs.cycleStartDay,
          budgetWarningThreshold: profilePrefs.budgetWarningThreshold,
        }));

        unsubscribeExpenses = subscribePersonalExpenses(
          uid,
          (liveExpenses) => {
            if (cancelled) return;
            setExpenses(liveExpenses);
            setDataLoading(false);
            setDataError(null);
          },
          (error) => {
            if (cancelled) return;
            setDataError(formatFriendlyFirestoreError(error));
            setDataLoading(false);
          }
        );

        unsubscribeMemberships = subscribeUserMemberships(
          uid,
          (liveMemberships) => {
            if (cancelled) return;
            setMemberships(liveMemberships);
            setMembershipsLoading(false);
          },
          (error) => {
            if (cancelled) return;
            setDataError(formatFriendlyFirestoreError(error));
            setMembershipsLoading(false);
          }
        );
      })
      .catch((error) => {
        if (cancelled) return;
        setDataError(
          formatFriendlyFirestoreError(
            error instanceof Error ? error : new Error(String(error))
          )
        );
        setDataLoading(false);
        setMembershipsLoading(false);
      });

    return () => {
      cancelled = true;
      if (unsubscribeExpenses) unsubscribeExpenses();
      if (unsubscribeMemberships) unsubscribeMemberships();
    };
  }, [authReady, uid, retryToken]);

  const handleNavigate = useCallback((route: RouteId) => {
    setActiveRoute(route);
    window.location.hash = `#/${route}`;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenAuthModal = useCallback(() => {
    clearAuthMessages();
    setAuthModalOpen(true);
  }, [clearAuthMessages]);

  const handleRetryData = useCallback(() => {
    setViewStatusOverride('ready');
    setRetryToken((prev) => prev + 1);
  }, []);

  const handleOpenAddExpense = useCallback(() => {
    if (!uid) {
      handleOpenAuthModal();
      return;
    }
    setEditingTarget(null);
    setDefaultExpenseGroupId(null);
    setExpenseModalOpen(true);
  }, [uid, handleOpenAuthModal]);

  const handleOpenAddSharedExpense = useCallback(
    (groupId: string) => {
      if (!uid) {
        handleOpenAuthModal();
        return;
      }
      setEditingTarget(null);
      setDefaultExpenseGroupId(groupId);
      setExpenseModalOpen(true);
    },
    [uid, handleOpenAuthModal]
  );

  const handleOpenEditPrivateExpense = useCallback((expense: PersonalExpense) => {
    setEditingTarget({ kind: 'private', expense });
    setDefaultExpenseGroupId(null);
    setExpenseModalOpen(true);
  }, []);

  const handleOpenEditSharedExpense = useCallback(
    (expense: SharedGroupExpense, groupName: string) => {
      setEditingTarget({ kind: 'group', expense, groupName });
      setDefaultExpenseGroupId(expense.groupId);
      setExpenseModalOpen(true);
    },
    []
  );

  const handleSubmitExpense = useCallback(
    async (
      payload: ExpenseFormSubmitPayload,
      target: EditableExpenseTarget
    ) => {
      if (!uid) {
        throw new Error('Please sign in before saving an expense.');
      }
      try {
        if (target?.kind === 'private') {
          await updatePersonalExpense(uid, target.expense.id, payload.draft);
          return;
        }
        if (target?.kind === 'group') {
          await updateSharedGroupExpense(
            target.expense.groupId,
            target.expense.id,
            payload.draft
          );
          return;
        }
        if (payload.targetType === 'group') {
          if (!payload.selectedGroupId) {
            throw new Error('Please choose which group to share this expense with.');
          }
          await createSharedGroupExpense(
            uid,
            settings.displayName,
            payload.selectedGroupId,
            payload.draft
          );
          return;
        }
        await createPersonalExpense(uid, payload.draft);
      } catch (error) {
        throw new Error(
          formatFriendlyFirestoreError(
            error instanceof Error ? error : new Error(String(error))
          )
        );
      }
    },
    [uid, settings.displayName]
  );

  const handleDeletePrivateExpense = useCallback(
    async (expenseId: string) => {
      if (!uid) {
        throw new Error('Please sign in to delete expenses.');
      }
      try {
        await deletePersonalExpense(uid, expenseId);
      } catch (error) {
        throw new Error(
          formatFriendlyFirestoreError(
            error instanceof Error ? error : new Error(String(error))
          )
        );
      }
    },
    [uid]
  );

  const handleClearPendingInviteToken = useCallback(() => {
    setPendingInviteToken(null);
    if (window.location.hash.includes('invite=')) {
      window.location.hash = '#/family-hub';
    }
  }, []);

  const handleUpdateSettings = useCallback(
    async (next: AppSettings) => {
      const previousDisplayName = settings.displayName;
      setSettings(next);
      if (uid) {
        try {
          await updateUserProfilePreferences(uid, {
            displayName: next.displayName,
            householdName: next.householdName,
            numberingStyle: next.numberingStyle,
            cycleStartDay: next.cycleStartDay,
            budgetWarningThreshold: next.budgetWarningThreshold,
          });
          if (
            next.displayName.trim() !== previousDisplayName.trim() &&
            memberships.length > 0
          ) {
            await syncMemberDisplayNameAcrossGroups(
              uid,
              memberships.map((m) => m.groupId),
              next.displayName
            );
          }
        } catch (error) {
          throw new Error(
            formatFriendlyFirestoreError(
              error instanceof Error ? error : new Error(String(error))
            )
          );
        }
      }
    },
    [uid, settings.displayName, memberships]
  );

  const handleResetPreviewData = useCallback(() => {
    setViewStatusOverride('ready');
  }, []);

  const isAuthenticated = Boolean(uid);

  const authUserSummary = useMemo(
    () =>
      user
        ? {
            uid: user.uid,
            email: user.email,
            emailVerified: user.emailVerified,
          }
        : null,
    // userRevision ensures refreshed emailVerified/profile metadata propagates without spreading Firebase User
    [user, userRevision]
  );

  const renderActivePage = () => {
    switch (activeRoute) {
      case 'dashboard':
        return (
          <DashboardPage
            expenses={expenses}
            memberships={memberships}
            settings={settings}
            isAuthenticated={isAuthenticated}
            authReady={authReady}
            dataLoading={dataLoading}
            dataError={dataError}
            viewStatusOverride={viewStatusOverride}
            onRetryData={handleRetryData}
            onNavigate={handleNavigate}
            onOpenAddExpense={handleOpenAddExpense}
            onEditExpense={handleOpenEditPrivateExpense}
          />
        );
      case 'transactions':
        return (
          <TransactionsPage
            expenses={expenses}
            settings={settings}
            isAuthenticated={isAuthenticated}
            authReady={authReady}
            dataLoading={dataLoading}
            dataError={dataError}
            viewStatusOverride={viewStatusOverride}
            onRetryData={handleRetryData}
            onOpenAddExpense={handleOpenAddExpense}
            onEditExpense={handleOpenEditPrivateExpense}
            onDeleteExpense={handleDeletePrivateExpense}
          />
        );
      case 'family-hub':
        return (
          <FamilyHubPage
            user={authUserSummary}
            authReady={authReady}
            settings={settings}
            memberships={memberships}
            membershipsLoading={membershipsLoading}
            viewStatusOverride={viewStatusOverride}
            pendingInviteToken={pendingInviteToken}
            onClearPendingInviteToken={handleClearPendingInviteToken}
            onOpenAddSharedExpense={handleOpenAddSharedExpense}
            onEditSharedExpense={handleOpenEditSharedExpense}
          />
        );
      case 'analytics':
        return (
          <AnalyticsPage
            expenses={expenses}
            settings={settings}
            isAuthenticated={isAuthenticated}
            authReady={authReady}
            dataLoading={dataLoading}
            dataError={dataError}
            viewStatusOverride={viewStatusOverride}
            onRetryData={handleRetryData}
            onOpenAddExpense={handleOpenAddExpense}
          />
        );
      case 'budgets':
        return (
          <BudgetsPage
            user={authUserSummary}
            authReady={authReady}
            personalExpenses={expenses}
            memberships={memberships}
            settings={settings}
            viewStatus={viewStatusOverride}
            onRefresh={handleRetryData}
            onSignIn={handleOpenAuthModal}
          />
        );
      case 'simulator':
        return (
          <SimulatorPage
            user={authUserSummary}
            authReady={authReady}
            personalExpenses={expenses}
            memberships={memberships}
            settings={settings}
            onSignIn={handleOpenAuthModal}
          />
        );
      case 'settings':
        return (
          <SettingsPage
            settings={settings}
            viewStatus={viewStatusOverride}
            isAuthenticated={isAuthenticated}
            userEmail={user?.email ?? null}
            emailVerified={Boolean(user?.emailVerified)}
            authBusy={authBusy}
            authNotice={authNotice}
            authError={authError}
            onSignIn={handleOpenAuthModal}
            onSignOut={() => void signOutUser()}
            onResendVerification={resendVerificationEmail}
            onRefreshAccountStatus={refreshUserState}
            onUpdateSettings={handleUpdateSettings}
            onResetSessionData={handleResetPreviewData}
            onSetViewStatus={setViewStatusOverride}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      <AppShell
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        householdName={settings.householdName}
        displayName={settings.displayName}
        isAuthenticated={isAuthenticated}
        authReady={authReady}
        authBusy={authBusy}
        onSignIn={handleOpenAuthModal}
        onSignOut={() => void signOutUser()}
        onOpenAddExpense={handleOpenAddExpense}
      >
        {renderActivePage()}
      </AppShell>

      <ExpenseFormModal
        isOpen={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingTarget(null);
          setDefaultExpenseGroupId(null);
        }}
        editingTarget={editingTarget}
        defaultGroupId={defaultExpenseGroupId}
        memberships={memberships}
        onSubmitExpense={handleSubmitExpense}
      />

      <Modal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        title="Sign in to SpendSphere"
        subtitle="Log in, register a new account, reset your password, or continue with Google."
      >
        <SignInCard compact />
      </Modal>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SpendSphereWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
