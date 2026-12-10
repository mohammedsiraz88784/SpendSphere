import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  buildDemoShowcaseDataset,
  materializeDemoRecordsForVerification,
} from '../data/demoShowcaseData';
import type {
  AppSettings,
  BudgetFormDraft,
  ExpenseGroup,
  GoalFormDraft,
  GroupInvitation,
  GroupKind,
  GroupMemberRecord,
  PersistentBudget,
  PersistentGoal,
  PersonalExpense,
  PersonalExpenseDraft,
  SharedGroupExpense,
  SimulationScenario,
  UserGroupMembership,
} from '../types/finance';
import {
  validateBudgetDraft,
  validateGoalDraft,
} from '../utils/budgetsAndInsights';
import { DEMO_ACCOUNT_ROLES } from '../utils/demoIdentity';
import { validateExpenseDraft } from '../utils/expenseAnalytics';
import {
  validateSimulationScenarioInput,
  type SimulationScenarioInput,
} from '../utils/financialSimulator';
import {
  GROUP_CONSTRAINTS,
  generateSecureInviteToken,
  validateGroupForm,
  type GroupFormInput,
} from '../utils/groupValidation';
import { useAuth } from './AuthContext';

export const DEMO_LOCAL_UIDS = {
  ownerUid: 'demo_local_owner_aarav',
  memberUid: 'demo_local_member_priya',
  viewerUid: 'demo_local_viewer_vikram',
} as const;

export interface DemoWorkspaceState {
  settings: AppSettings;
  personalExpenses: PersonalExpense[];
  groups: Record<string, ExpenseGroup>;
  memberships: UserGroupMembership[];
  membersByGroup: Record<string, GroupMemberRecord[]>;
  groupExpensesByGroup: Record<string, SharedGroupExpense[]>;
  invitationsByGroup: Record<string, GroupInvitation[]>;
  personalBudgets: PersistentBudget[];
  groupBudgetsByGroup: Record<string, PersistentBudget[]>;
  personalGoals: PersistentGoal[];
  groupGoalsByGroup: Record<string, PersistentGoal[]>;
  simulations: SimulationScenario[];
}

export function createInitialDemoWorkspaceState(
  referenceDate: Date = new Date()
): DemoWorkspaceState {
  const bundle = buildDemoShowcaseDataset(referenceDate);
  const records = materializeDemoRecordsForVerification(bundle, DEMO_LOCAL_UIDS);
  const nowIso = referenceDate.toISOString();
  const groupId = bundle.group.id;

  const groupRecord: ExpenseGroup = {
    id: groupId,
    name: bundle.group.name,
    kind: bundle.group.kind,
    description: bundle.group.description,
    currencyCode: 'INR',
    monthlyPoolTargetMinor: bundle.group.monthlyPoolTargetMinor,
    ownerId: DEMO_LOCAL_UIDS.ownerUid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const groupMembers: GroupMemberRecord[] = [
    {
      userId: DEMO_LOCAL_UIDS.ownerUid,
      groupId,
      displayName: DEMO_ACCOUNT_ROLES.owner.displayName,
      role: 'owner',
      invitedBy: DEMO_LOCAL_UIDS.ownerUid,
      joinedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      userId: DEMO_LOCAL_UIDS.memberUid,
      groupId,
      displayName: DEMO_ACCOUNT_ROLES.member.displayName,
      role: 'member',
      invitedBy: DEMO_LOCAL_UIDS.ownerUid,
      joinedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      userId: DEMO_LOCAL_UIDS.viewerUid,
      groupId,
      displayName: DEMO_ACCOUNT_ROLES.viewer.displayName,
      role: 'viewer',
      invitedBy: DEMO_LOCAL_UIDS.ownerUid,
      joinedAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const membershipRecord: UserGroupMembership = {
    userId: DEMO_LOCAL_UIDS.ownerUid,
    groupId,
    groupName: groupRecord.name,
    groupKind: groupRecord.kind,
    role: 'owner',
    joinedAt: nowIso,
    updatedAt: nowIso,
  };

  const sortedPersonal = [...records.personalExpenses].sort((a, b) =>
    b.expenseDate.localeCompare(a.expenseDate)
  );
  const sortedGroupExpenses = [...records.groupExpenses].sort((a, b) =>
    b.expenseDate.localeCompare(a.expenseDate)
  );

  return {
    settings: {
      displayName: DEMO_ACCOUNT_ROLES.owner.displayName,
      householdName: DEMO_ACCOUNT_ROLES.owner.householdName,
      numberingStyle: 'indian',
      cycleStartDay: 1,
      defaultScope: 'shared',
      showSharedInDashboard: true,
      budgetWarningThreshold: 80,
    },
    personalExpenses: sortedPersonal,
    groups: { [groupId]: groupRecord },
    memberships: [membershipRecord],
    membersByGroup: { [groupId]: groupMembers },
    groupExpensesByGroup: { [groupId]: sortedGroupExpenses },
    invitationsByGroup: { [groupId]: [] },
    personalBudgets: records.personalBudgets,
    groupBudgetsByGroup: { [groupId]: records.groupBudgets },
    personalGoals: records.personalGoals,
    groupGoalsByGroup: { [groupId]: records.groupGoals },
    simulations: records.simulations,
  };
}

export interface DemoSessionContextValue {
  isDemoActive: boolean;
  demoError: string | null;
  demoUser: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
  workspace: DemoWorkspaceState | null;
  enterDemoMode: () => boolean;
  exitDemoMode: () => void;
  resetDemoSession: () => void;
  clearDemoError: () => void;
  // In-memory mutations (NEVER touch Firebase Auth or Cloud Firestore)
  updateDemoSettings: (next: AppSettings) => void;
  addDemoPersonalExpense: (draft: PersonalExpenseDraft) => string;
  updateDemoPersonalExpense: (expenseId: string, draft: PersonalExpenseDraft) => void;
  deleteDemoPersonalExpense: (expenseId: string) => void;
  addDemoSharedExpense: (groupId: string, draft: PersonalExpenseDraft) => string;
  updateDemoSharedExpense: (
    groupId: string,
    expenseId: string,
    draft: PersonalExpenseDraft
  ) => void;
  deleteDemoSharedExpense: (groupId: string, expenseId: string) => void;
  createDemoGroup: (input: GroupFormInput) => string;
  updateDemoGroupSettings: (groupId: string, input: GroupFormInput) => void;
  updateDemoMemberRole: (
    groupId: string,
    targetUserId: string,
    nextRole: 'member' | 'viewer'
  ) => void;
  removeDemoMember: (groupId: string, targetUserId: string) => void;
  leaveDemoGroup: (groupId: string) => void;
  createDemoInvitation: (
    group: Pick<ExpenseGroup, 'id' | 'name' | 'kind'>,
    options: {
      role: 'member' | 'viewer';
      invitedEmail?: string;
      expiresInDays: number;
      maxUses: number;
    }
  ) => GroupInvitation;
  revokeDemoInvitation: (groupId: string, token: string) => void;
  saveDemoBudget: (
    scopeType: 'personal' | 'group',
    groupId: string | null,
    draft: BudgetFormDraft,
    editingBudgetId?: string
  ) => string;
  deleteDemoBudget: (
    scopeType: 'personal' | 'group',
    groupId: string | null,
    budgetId: string
  ) => void;
  saveDemoGoal: (
    scopeType: 'personal' | 'group',
    groupId: string | null,
    draft: GoalFormDraft,
    editingGoalId?: string
  ) => string;
  deleteDemoGoal: (
    scopeType: 'personal' | 'group',
    groupId: string | null,
    goalId: string
  ) => void;
  saveDemoSimulation: (
    input: SimulationScenarioInput,
    editingScenarioId?: string
  ) => string;
  deleteDemoSimulation: (scenarioId: string) => void;
}

const DEMO_USER_SUMMARY = {
  uid: DEMO_LOCAL_UIDS.ownerUid,
  email: DEMO_ACCOUNT_ROLES.owner.defaultEmail,
  emailVerified: true,
};

const DemoSessionContext = createContext<DemoSessionContextValue | null>(null);

function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Provides a strictly isolated, browser-memory-only Demo Mode powered by
 * fictional Indian household INR showcase data.
 *
 * Isolation guarantees:
 * - Zero Firebase Auth mutations and zero Cloud Firestore reads or writes.
 * - Automatically exits if a real Firebase Auth session becomes active.
 * - Never persists demo data into real accounts or localStorage.
 */
export function DemoSessionProvider({ children }: { children: React.ReactNode }) {
  const { user: realFirebaseUser } = useAuth();
  const [workspace, setWorkspace] = useState<DemoWorkspaceState | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  // Immediately exit Demo Mode whenever a real authenticated Firebase user is present
  useEffect(() => {
    if (realFirebaseUser) {
      setWorkspace(null);
      setDemoError(null);
    }
  }, [realFirebaseUser]);

  const enterDemoMode = useCallback((): boolean => {
    if (realFirebaseUser) {
      setDemoError(
        'Sign out of your active account before opening the fictional Demo Mode.'
      );
      return false;
    }
    try {
      const fresh = createInitialDemoWorkspaceState(new Date());
      setWorkspace(fresh);
      setDemoError(null);
      return true;
    } catch (error) {
      setWorkspace(null);
      setDemoError(
        error instanceof Error
          ? `Unable to initialize demo workspace: ${error.message}`
          : 'Unable to initialize demo workspace right now. Please try again or return to Sign In.'
      );
      return false;
    }
  }, [realFirebaseUser]);

  const exitDemoMode = useCallback(() => {
    setWorkspace(null);
    setDemoError(null);
  }, []);

  const resetDemoSession = useCallback(() => {
    try {
      setWorkspace(createInitialDemoWorkspaceState(new Date()));
      setDemoError(null);
    } catch {
      setDemoError('Unable to reset demo data right now.');
    }
  }, []);

  const clearDemoError = useCallback(() => {
    setDemoError(null);
  }, []);

  const updateDemoSettings = useCallback((next: AppSettings) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const safeDisplayName =
        next.displayName.trim().slice(0, 80) || prev.settings.displayName;
      const nextMembersByGroup: Record<string, GroupMemberRecord[]> = {};
      for (const [gid, list] of Object.entries(prev.membersByGroup)) {
        nextMembersByGroup[gid] = list.map((m) =>
          m.userId === DEMO_LOCAL_UIDS.ownerUid
            ? { ...m, displayName: safeDisplayName }
            : m
        );
      }
      return {
        ...prev,
        settings: {
          ...next,
          displayName: safeDisplayName,
          householdName:
            next.householdName.trim().slice(0, 80) || prev.settings.householdName,
        },
        membersByGroup: nextMembersByGroup,
      };
    });
  }, []);

  const addDemoPersonalExpense = useCallback(
    (draft: PersonalExpenseDraft): string => {
      const validation = validateExpenseDraft(draft);
      if (!validation.ok) {
        throw new Error(
          Object.values(validation.errors)[0] || 'Invalid expense details.'
        );
      }
      const id = makeLocalId('demo_pexp_usr');
      const nowIso = new Date().toISOString();
      const record: PersonalExpense = {
        id,
        ownerId: DEMO_LOCAL_UIDS.ownerUid,
        amountMinor: validation.data.amountMinor,
        currencyCode: 'INR',
        category: validation.data.category,
        description: validation.data.description,
        expenseDate: validation.data.expenseDate,
        paymentMethod: validation.data.paymentMethod,
        merchant: validation.data.merchant || undefined,
        visibility:
          validation.data.visibility === 'household_ready'
            ? 'household_ready'
            : 'private',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setWorkspace((prev) => {
        if (!prev) return prev;
        const nextList = [record, ...prev.personalExpenses].sort((a, b) =>
          b.expenseDate.localeCompare(a.expenseDate)
        );
        return { ...prev, personalExpenses: nextList };
      });
      return id;
    },
    []
  );

  const updateDemoPersonalExpense = useCallback(
    (expenseId: string, draft: PersonalExpenseDraft) => {
      const validation = validateExpenseDraft(draft);
      if (!validation.ok) {
        throw new Error(
          Object.values(validation.errors)[0] || 'Invalid expense details.'
        );
      }
      const nowIso = new Date().toISOString();
      setWorkspace((prev) => {
        if (!prev) return prev;
        const nextList = prev.personalExpenses
          .map((item) =>
            item.id === expenseId
              ? {
                  ...item,
                  amountMinor: validation.data.amountMinor,
                  category: validation.data.category,
                  description: validation.data.description,
                  expenseDate: validation.data.expenseDate,
                  paymentMethod: validation.data.paymentMethod,
                  merchant: validation.data.merchant || undefined,
                  visibility: (validation.data.visibility === 'household_ready'
                    ? 'household_ready'
                    : 'private') as PersonalExpense['visibility'],
                  updatedAt: nowIso,
                }
              : item
          )
          .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
        return { ...prev, personalExpenses: nextList };
      });
    },
    []
  );

  const deleteDemoPersonalExpense = useCallback((expenseId: string) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        personalExpenses: prev.personalExpenses.filter((e) => e.id !== expenseId),
      };
    });
  }, []);

  const addDemoSharedExpense = useCallback(
    (groupId: string, draft: PersonalExpenseDraft): string => {
      const validation = validateExpenseDraft(draft);
      if (!validation.ok) {
        throw new Error(
          Object.values(validation.errors)[0] || 'Invalid shared expense details.'
        );
      }
      const id = makeLocalId('demo_gexp_usr');
      const nowIso = new Date().toISOString();
      setWorkspace((prev) => {
        if (!prev) return prev;
        const existing = prev.groupExpensesByGroup[groupId] ?? [];
        const record: SharedGroupExpense = {
          id,
          ownerId: DEMO_LOCAL_UIDS.ownerUid,
          ownerName: prev.settings.displayName,
          groupId,
          amountMinor: validation.data.amountMinor,
          currencyCode: 'INR',
          category: validation.data.category,
          description: validation.data.description,
          expenseDate: validation.data.expenseDate,
          paymentMethod: validation.data.paymentMethod,
          merchant: validation.data.merchant || undefined,
          visibility: 'group_shared',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextList = [record, ...existing].sort((a, b) =>
          b.expenseDate.localeCompare(a.expenseDate)
        );
        return {
          ...prev,
          groupExpensesByGroup: {
            ...prev.groupExpensesByGroup,
            [groupId]: nextList,
          },
        };
      });
      return id;
    },
    []
  );

  const updateDemoSharedExpense = useCallback(
    (groupId: string, expenseId: string, draft: PersonalExpenseDraft) => {
      const validation = validateExpenseDraft(draft);
      if (!validation.ok) {
        throw new Error(
          Object.values(validation.errors)[0] || 'Invalid shared expense details.'
        );
      }
      const nowIso = new Date().toISOString();
      setWorkspace((prev) => {
        if (!prev) return prev;
        const existing = prev.groupExpensesByGroup[groupId] ?? [];
        const nextList = existing
          .map((item) =>
            item.id === expenseId
              ? {
                  ...item,
                  amountMinor: validation.data.amountMinor,
                  category: validation.data.category,
                  description: validation.data.description,
                  expenseDate: validation.data.expenseDate,
                  paymentMethod: validation.data.paymentMethod,
                  merchant: validation.data.merchant || undefined,
                  updatedAt: nowIso,
                }
              : item
          )
          .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
        return {
          ...prev,
          groupExpensesByGroup: {
            ...prev.groupExpensesByGroup,
            [groupId]: nextList,
          },
        };
      });
    },
    []
  );

  const deleteDemoSharedExpense = useCallback(
    (groupId: string, expenseId: string) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const existing = prev.groupExpensesByGroup[groupId] ?? [];
        return {
          ...prev,
          groupExpensesByGroup: {
            ...prev.groupExpensesByGroup,
            [groupId]: existing.filter((e) => e.id !== expenseId),
          },
        };
      });
    },
    []
  );

  const createDemoGroup = useCallback((input: GroupFormInput): string => {
    const validation = validateGroupForm(input);
    if (!validation.ok) {
      throw new Error(
        Object.values(validation.errors)[0] || 'Invalid group details.'
      );
    }
    const id = makeLocalId('demo_grp');
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => {
      if (!prev) return prev;
      const newGroup: ExpenseGroup = {
        id,
        name: validation.data.name,
        kind: validation.data.kind,
        description: validation.data.description || undefined,
        currencyCode: 'INR',
        monthlyPoolTargetMinor: validation.data.monthlyPoolTargetMinor,
        ownerId: DEMO_LOCAL_UIDS.ownerUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const ownerMember: GroupMemberRecord = {
        userId: DEMO_LOCAL_UIDS.ownerUid,
        groupId: id,
        displayName: prev.settings.displayName,
        role: 'owner',
        invitedBy: DEMO_LOCAL_UIDS.ownerUid,
        joinedAt: nowIso,
        updatedAt: nowIso,
      };
      const membership: UserGroupMembership = {
        userId: DEMO_LOCAL_UIDS.ownerUid,
        groupId: id,
        groupName: newGroup.name,
        groupKind: newGroup.kind,
        role: 'owner',
        joinedAt: nowIso,
        updatedAt: nowIso,
      };
      return {
        ...prev,
        groups: { ...prev.groups, [id]: newGroup },
        memberships: [...prev.memberships, membership],
        membersByGroup: { ...prev.membersByGroup, [id]: [ownerMember] },
        groupExpensesByGroup: { ...prev.groupExpensesByGroup, [id]: [] },
        invitationsByGroup: { ...prev.invitationsByGroup, [id]: [] },
        groupBudgetsByGroup: { ...prev.groupBudgetsByGroup, [id]: [] },
        groupGoalsByGroup: { ...prev.groupGoalsByGroup, [id]: [] },
      };
    });
    return id;
  }, []);

  const updateDemoGroupSettings = useCallback(
    (groupId: string, input: GroupFormInput) => {
      const validation = validateGroupForm(input);
      if (!validation.ok) {
        throw new Error(
          Object.values(validation.errors)[0] || 'Invalid group settings.'
        );
      }
      const nowIso = new Date().toISOString();
      setWorkspace((prev) => {
        if (!prev || !prev.groups[groupId]) return prev;
        const updatedGroup: ExpenseGroup = {
          ...prev.groups[groupId],
          name: validation.data.name,
          kind: validation.data.kind,
          description: validation.data.description || undefined,
          monthlyPoolTargetMinor: validation.data.monthlyPoolTargetMinor,
          updatedAt: nowIso,
        };
        return {
          ...prev,
          groups: { ...prev.groups, [groupId]: updatedGroup },
          memberships: prev.memberships.map((m) =>
            m.groupId === groupId
              ? {
                  ...m,
                  groupName: updatedGroup.name,
                  groupKind: updatedGroup.kind,
                  updatedAt: nowIso,
                }
              : m
          ),
        };
      });
    },
    []
  );

  const updateDemoMemberRole = useCallback(
    (groupId: string, targetUserId: string, nextRole: 'member' | 'viewer') => {
      if (targetUserId === DEMO_LOCAL_UIDS.ownerUid) {
        throw new Error('Group owners cannot downgrade their own role.');
      }
      const nowIso = new Date().toISOString();
      setWorkspace((prev) => {
        if (!prev) return prev;
        const existing = prev.membersByGroup[groupId] ?? [];
        return {
          ...prev,
          membersByGroup: {
            ...prev.membersByGroup,
            [groupId]: existing.map((m) =>
              m.userId === targetUserId
                ? { ...m, role: nextRole, updatedAt: nowIso }
                : m
            ),
          },
        };
      });
    },
    []
  );

  const removeDemoMember = useCallback(
    (groupId: string, targetUserId: string) => {
      if (targetUserId === DEMO_LOCAL_UIDS.ownerUid) {
        throw new Error('Group owners cannot remove themselves.');
      }
      setWorkspace((prev) => {
        if (!prev) return prev;
        const existing = prev.membersByGroup[groupId] ?? [];
        return {
          ...prev,
          membersByGroup: {
            ...prev.membersByGroup,
            [groupId]: existing.filter((m) => m.userId !== targetUserId),
          },
        };
      });
    },
    []
  );

  const leaveDemoGroup = useCallback((groupId: string) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const membership = prev.memberships.find((m) => m.groupId === groupId);
      if (membership?.role === 'owner') {
        throw new Error(
          'Group owners cannot leave a group they own. Manage settings or create a separate group instead.'
        );
      }
      return {
        ...prev,
        memberships: prev.memberships.filter((m) => m.groupId !== groupId),
      };
    });
  }, []);

  const createDemoInvitation = useCallback(
    (
      group: Pick<ExpenseGroup, 'id' | 'name' | 'kind'>,
      options: {
        role: 'member' | 'viewer';
        invitedEmail?: string;
        expiresInDays: number;
        maxUses: number;
      }
    ): GroupInvitation => {
      const token = generateSecureInviteToken(32);
      const clampedDays = Math.min(
        GROUP_CONSTRAINTS.maxInviteDays,
        Math.max(GROUP_CONSTRAINTS.minInviteDays, Math.trunc(options.expiresInDays))
      );
      const clampedUses = Math.min(
        GROUP_CONSTRAINTS.maxInviteUses,
        Math.max(1, Math.trunc(options.maxUses))
      );
      const invitedEmailLower = (options.invitedEmail ?? '').trim().toLowerCase();
      if (invitedEmailLower && !invitedEmailLower.includes('@')) {
        throw new Error(
          'Enter a valid email address or leave blank for an open link/code.'
        );
      }
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(
        Date.now() + clampedDays * 24 * 60 * 60 * 1000
      ).toISOString();

      const invite: GroupInvitation = {
        token,
        groupId: group.id,
        groupName: group.name,
        groupKind: group.kind as GroupKind,
        role: options.role,
        status: 'active',
        invitedEmailLower,
        maxUses: invitedEmailLower ? 1 : clampedUses,
        usedCount: 0,
        expiresAt,
        createdBy: DEMO_LOCAL_UIDS.ownerUid,
        createdByName: workspace?.settings.displayName ?? DEMO_ACCOUNT_ROLES.owner.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setWorkspace((prev) => {
        if (!prev) return prev;
        const existing = prev.invitationsByGroup[group.id] ?? [];
        return {
          ...prev,
          invitationsByGroup: {
            ...prev.invitationsByGroup,
            [group.id]: [invite, ...existing],
          },
        };
      });

      return invite;
    },
    [workspace?.settings.displayName]
  );

  const revokeDemoInvitation = useCallback((groupId: string, token: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => {
      if (!prev) return prev;
      const existing = prev.invitationsByGroup[groupId] ?? [];
      return {
        ...prev,
        invitationsByGroup: {
          ...prev.invitationsByGroup,
          [groupId]: existing.map((inv) =>
            inv.token === token
              ? { ...inv, status: 'revoked', updatedAt: nowIso }
              : inv
          ),
        },
      };
    });
  }, []);

  const saveDemoBudget = useCallback(
    (
      scopeType: 'personal' | 'group',
      groupId: string | null,
      draft: BudgetFormDraft,
      editingBudgetId?: string
    ): string => {
      const existingList =
        scopeType === 'group' && groupId
          ? workspace?.groupBudgetsByGroup[groupId] ?? []
          : workspace?.personalBudgets ?? [];

      const validated = validateBudgetDraft(draft, existingList, editingBudgetId);
      if (!validated.ok || !validated.value) {
        throw new Error(
          Object.values(validated.errors)[0] || 'Invalid budget details.'
        );
      }

      const id = editingBudgetId ?? makeLocalId('demo_bgt_usr');
      const nowIso = new Date().toISOString();
      const budgetRecord: PersistentBudget = {
        id,
        scopeType,
        ownerId: DEMO_LOCAL_UIDS.ownerUid,
        groupId: scopeType === 'group' && groupId ? groupId : '',
        budgetKind: validated.value.budgetKind,
        category: validated.value.category,
        limitMinor: validated.value.limitMinor,
        currencyCode: 'INR',
        warningThresholdPercent: validated.value.warningThresholdPercent,
        notes: validated.value.notes || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setWorkspace((prev) => {
        if (!prev) return prev;
        if (scopeType === 'group' && groupId) {
          const list = prev.groupBudgetsByGroup[groupId] ?? [];
          const next = editingBudgetId
            ? list.map((b) =>
                b.id === editingBudgetId
                  ? { ...budgetRecord, createdAt: b.createdAt }
                  : b
              )
            : [...list, budgetRecord];
          return {
            ...prev,
            groupBudgetsByGroup: { ...prev.groupBudgetsByGroup, [groupId]: next },
          };
        }
        const next = editingBudgetId
          ? prev.personalBudgets.map((b) =>
              b.id === editingBudgetId
                ? { ...budgetRecord, createdAt: b.createdAt }
                : b
            )
          : [...prev.personalBudgets, budgetRecord];
        return { ...prev, personalBudgets: next };
      });

      return id;
    },
    [workspace]
  );

  const deleteDemoBudget = useCallback(
    (
      scopeType: 'personal' | 'group',
      groupId: string | null,
      budgetId: string
    ) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        if (scopeType === 'group' && groupId) {
          const list = prev.groupBudgetsByGroup[groupId] ?? [];
          return {
            ...prev,
            groupBudgetsByGroup: {
              ...prev.groupBudgetsByGroup,
              [groupId]: list.filter((b) => b.id !== budgetId),
            },
          };
        }
        return {
          ...prev,
          personalBudgets: prev.personalBudgets.filter((b) => b.id !== budgetId),
        };
      });
    },
    []
  );

  const saveDemoGoal = useCallback(
    (
      scopeType: 'personal' | 'group',
      groupId: string | null,
      draft: GoalFormDraft,
      editingGoalId?: string
    ): string => {
      const validated = validateGoalDraft(draft);
      if (!validated.ok || !validated.value) {
        throw new Error(
          Object.values(validated.errors)[0] || 'Invalid goal details.'
        );
      }

      const id = editingGoalId ?? makeLocalId('demo_goal_usr');
      const nowIso = new Date().toISOString();
      const ownerName =
        workspace?.settings.displayName ?? DEMO_ACCOUNT_ROLES.owner.displayName;
      const goalRecord: PersistentGoal = {
        id,
        scopeType,
        ownerId: DEMO_LOCAL_UIDS.ownerUid,
        ownerName,
        groupId: scopeType === 'group' && groupId ? groupId : '',
        name: validated.value.name,
        targetMinor: validated.value.targetMinor,
        currentMinor: validated.value.currentMinor,
        monthlyContributionMinor: validated.value.monthlyContributionMinor,
        targetDate: validated.value.targetDate,
        status: validated.value.status,
        currencyCode: 'INR',
        notes: validated.value.notes || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setWorkspace((prev) => {
        if (!prev) return prev;
        if (scopeType === 'group' && groupId) {
          const list = prev.groupGoalsByGroup[groupId] ?? [];
          const next = editingGoalId
            ? list.map((g) =>
                g.id === editingGoalId
                  ? { ...goalRecord, ownerId: g.ownerId, ownerName: g.ownerName, createdAt: g.createdAt }
                  : g
              )
            : [...list, goalRecord];
          return {
            ...prev,
            groupGoalsByGroup: { ...prev.groupGoalsByGroup, [groupId]: next },
          };
        }
        const next = editingGoalId
          ? prev.personalGoals.map((g) =>
              g.id === editingGoalId ? { ...goalRecord, createdAt: g.createdAt } : g
            )
          : [...prev.personalGoals, goalRecord];
        return { ...prev, personalGoals: next };
      });

      return id;
    },
    [workspace?.settings.displayName]
  );

  const deleteDemoGoal = useCallback(
    (
      scopeType: 'personal' | 'group',
      groupId: string | null,
      goalId: string
    ) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        if (scopeType === 'group' && groupId) {
          const list = prev.groupGoalsByGroup[groupId] ?? [];
          return {
            ...prev,
            groupGoalsByGroup: {
              ...prev.groupGoalsByGroup,
              [groupId]: list.filter((g) => g.id !== goalId),
            },
          };
        }
        return {
          ...prev,
          personalGoals: prev.personalGoals.filter((g) => g.id !== goalId),
        };
      });
    },
    []
  );

  const saveDemoSimulation = useCallback(
    (input: SimulationScenarioInput, editingScenarioId?: string): string => {
      const validation = validateSimulationScenarioInput(input);
      if (!validation.ok) {
        throw new Error(
          Object.values(validation.errors)[0] || 'Invalid simulation scenario.'
        );
      }

      const id = editingScenarioId ?? makeLocalId('demo_sim_usr');
      const nowIso = new Date().toISOString();
      const scenario: SimulationScenario = {
        id,
        ownerId: DEMO_LOCAL_UIDS.ownerUid,
        name: validation.data.name,
        scopeType: validation.data.scopeType,
        groupId: validation.data.groupId,
        groupName: validation.data.groupName,
        category: validation.data.category,
        periodPreset: validation.data.periodPreset,
        baselineSource: validation.data.baselineSource,
        baselineMonthlyMinor: validation.data.baselineMonthlyMinor,
        reductionPercent: validation.data.reductionPercent,
        monthlySavingsMinor: validation.data.monthlySavingsMinor,
        annualSavingsMinor: validation.data.annualSavingsMinor,
        revisedMonthlyMinor: validation.data.revisedMonthlyMinor,
        currencyCode: 'INR',
        goalId: validation.data.goalId,
        goalTitle: validation.data.goalTitle,
        goalTargetMinor: validation.data.goalTargetMinor,
        goalCurrentMinor: validation.data.goalCurrentMinor,
        goalMonthlyContributionMinor: validation.data.goalMonthlyContributionMinor,
        notes: validation.data.notes || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setWorkspace((prev) => {
        if (!prev) return prev;
        const next = editingScenarioId
          ? prev.simulations.map((s) =>
              s.id === editingScenarioId
                ? { ...scenario, createdAt: s.createdAt }
                : s
            )
          : [scenario, ...prev.simulations];
        return { ...prev, simulations: next };
      });

      return id;
    },
    []
  );

  const deleteDemoSimulation = useCallback((scenarioId: string) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        simulations: prev.simulations.filter((s) => s.id !== scenarioId),
      };
    });
  }, []);

  const isDemoActive = Boolean(workspace) && !realFirebaseUser;

  return (
    <DemoSessionContext.Provider
      value={{
        isDemoActive,
        demoError,
        demoUser: DEMO_USER_SUMMARY,
        workspace: isDemoActive ? workspace : null,
        enterDemoMode,
        exitDemoMode,
        resetDemoSession,
        clearDemoError,
        updateDemoSettings,
        addDemoPersonalExpense,
        updateDemoPersonalExpense,
        deleteDemoPersonalExpense,
        addDemoSharedExpense,
        updateDemoSharedExpense,
        deleteDemoSharedExpense,
        createDemoGroup,
        updateDemoGroupSettings,
        updateDemoMemberRole,
        removeDemoMember,
        leaveDemoGroup,
        createDemoInvitation,
        revokeDemoInvitation,
        saveDemoBudget,
        deleteDemoBudget,
        saveDemoGoal,
        deleteDemoGoal,
        saveDemoSimulation,
        deleteDemoSimulation,
      }}
    >
      {children}
    </DemoSessionContext.Provider>
  );
}

export function useDemoSession(): DemoSessionContextValue {
  const ctx = useContext(DemoSessionContext);
  if (!ctx) {
    throw new Error('useDemoSession must be used inside DemoSessionProvider');
  }
  return ctx;
}
