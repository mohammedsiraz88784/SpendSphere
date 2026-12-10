import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { INITIAL_SETTINGS } from './data/illustrativeData';
import { AuthProvider, useAuth } from './context/AuthContext';
import {
  DemoSessionProvider,
  useDemoSession,
} from './context/DemoSessionContext';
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
import { isDemoAccountEmail } from './utils/demoIdentity';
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
  const demo = useDemoSession();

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
  const isDemoLocal = demo.isDemoActive && !uid;

  // Automatically close auth modal once authenticated or demo mode starts
  useEffect(() => {
    if ((uid || isDemoLocal) && authModalOpen) {
      setAuthModalOpen(false);
    }
  }, [uid, isDemoLocal, authModalOpen]);

  // Bootstrap owner profile & subscribe to owner-scoped personal expenses + group memberships
  useEffect(() => {
    if (!authReady) return;

    const activeFirebaseUser = auth?.currentUser ?? null;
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
    if (!uid && !isDemoLocal) {
      handleOpenAuthModal();
      return;
    }
    setEditingTarget(null);
    setDefaultExpenseGroupId(null);
    setExpenseModalOpen(true);
  }, [uid, isDemoLocal, handleOpenAuthModal]);

  const handleOpenAddSharedExpense = useCallback(
    (groupId: string) => {
      if (!uid && !isDemoLocal) {
        handleOpenAuthModal();
        return;
      }
      setEditingTarget(null);
      setDefaultExpenseGroupId(groupId);
      setExpenseModalOpen(true);
    },
    [uid, isDemoLocal, handleOpenAuthModal]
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
      if (isDemoLocal) {
        if (target?.kind === 'private') {
          demo.updateDemoPersonalExpense(target.expense.id, payload.draft);
          return;
        }
        if (target?.kind === 'group') {
          demo.updateDemoSharedExpense(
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
          demo.addDemoSharedExpense(payload.selectedGroupId, payload.draft);
          return;
        }
        demo.addDemoPersonalExpense(payload.draft);
        return;
      }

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
    [uid, isDemoLocal, demo, settings.displayName]
  );

  const handleDeletePrivateExpense = useCallback(
    async (expenseId: string) => {
      if (isDemoLocal) {
        demo.deleteDemoPersonalExpense(expenseId);
        return;
      }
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
    [uid, isDemoLocal, demo]
  );

  const handleClearPendingInviteToken = useCallback(() => {
    setPendingInviteToken(null);
    if (window.location.hash.includes('invite=')) {
      window.location.hash = '#/family-hub';
    }
  }, []);

  const handleUpdateSettings = useCallback(
    async (next: AppSettings) => {
      if (isDemoLocal) {
        demo.updateDemoSettings(next);
        return;
      }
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
    [uid, isDemoLocal, demo, settings.displayName, memberships]
  );

  const handleResetPreviewData = useCallback(() => {
    setViewStatusOverride('ready');
    if (isDemoLocal) {
      demo.resetDemoSession();
    }
  }, [isDemoLocal, demo]);

  const handleExitDemoOrSignOut = useCallback(() => {
    if (isDemoLocal) {
      setViewStatusOverride('ready');
      demo.exitDemoMode();
      return;
    }
    void signOutUser();
  }, [isDemoLocal, demo, signOutUser]);

  const isAuthenticated = Boolean(uid) || isDemoLocal;
  const isDemoAccount = isDemoAccountEmail(user?.email) || isDemoLocal;

  const effectiveExpenses =
    isDemoLocal && demo.workspace ? demo.workspace.personalExpenses : expenses;
  const effectiveMemberships =
    isDemoLocal && demo.workspace ? demo.workspace.memberships : memberships;
  const effectiveSettings =
    isDemoLocal && demo.workspace ? demo.workspace.settings : settings;
  const effectiveDataLoading = isDemoLocal ? false : dataLoading;
  const effectiveMembershipsLoading = isDemoLocal ? false : membershipsLoading;
  const effectiveDataError = isDemoLocal ? demo.demoError : dataError;

  const authUserSummary = useMemo(
    () =>
      user
        ? {
            uid: user.uid,
            email: user.email,
            emailVerified: user.emailVerified,
          }
        : isDemoLocal
          ? demo.demoUser
          : null,
    // userRevision ensures refreshed emailVerified/profile metadata propagates without spreading Firebase User
    [user, userRevision, isDemoLocal, demo.demoUser]
  );

  const renderActivePage = () => {
    switch (activeRoute) {
      case 'dashboard':
        return (
          <DashboardPage
            expenses={effectiveExpenses}
            memberships={effectiveMemberships}
            settings={effectiveSettings}
            isAuthenticated={isAuthenticated}
            authReady={authReady}
            dataLoading={effectiveDataLoading}
            dataError={effectiveDataError}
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
            expenses={effectiveExpenses}
            settings={effectiveSettings}
            isAuthenticated={isAuthenticated}
            authReady={authReady}
            dataLoading={effectiveDataLoading}
            dataError={effectiveDataError}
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
            settings={effectiveSettings}
            memberships={effectiveMemberships}
            membershipsLoading={effectiveMembershipsLoading}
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
            expenses={effectiveExpenses}
            settings={effectiveSettings}
            isAuthenticated={isAuthenticated}
            authReady={authReady}
            dataLoading={effectiveDataLoading}
            dataError={effectiveDataError}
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
            personalExpenses={effectiveExpenses}
            memberships={effectiveMemberships}
            settings={effectiveSettings}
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
            personalExpenses={effectiveExpenses}
            memberships={effectiveMemberships}
            settings={effectiveSettings}
            onSignIn={handleOpenAuthModal}
          />
        );
      case 'settings':
        return (
          <SettingsPage
            settings={effectiveSettings}
            viewStatus={viewStatusOverride}
            isAuthenticated={isAuthenticated}
            isDemoAccount={isDemoAccount}
            isLocalDemoSession={isDemoLocal}
            userEmail={authUserSummary?.email ?? null}
            emailVerified={Boolean(authUserSummary?.emailVerified)}
            authBusy={authBusy}
            authNotice={authNotice}
            authError={authError}
            onSignIn={handleOpenAuthModal}
            onSignOut={handleExitDemoOrSignOut}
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
        householdName={effectiveSettings.householdName}
        displayName={effectiveSettings.displayName}
        isAuthenticated={isAuthenticated}
        isDemoAccount={isDemoAccount}
        isLocalDemoSession={isDemoLocal}
        onResetDemo={isDemoLocal ? demo.resetDemoSession : undefined}
        onExitDemo={isDemoLocal ? handleExitDemoOrSignOut : undefined}
        authReady={authReady}
        authBusy={authBusy}
        onSignIn={handleOpenAuthModal}
        onSignOut={handleExitDemoOrSignOut}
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
        memberships={effectiveMemberships}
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
        <DemoSessionProvider>
          <SpendSphereWorkspace />
        </DemoSessionProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
