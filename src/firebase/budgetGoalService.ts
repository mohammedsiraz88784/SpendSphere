import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import type {
  BudgetFormDraft,
  BudgetKind,
  ExpenseCategory,
  GoalFormDraft,
  GoalStoredStatus,
  PersistentBudget,
  PersistentGoal,
} from '../types/finance';
import {
  validateBudgetDraft,
  validateGoalDraft,
} from '../utils/budgetsAndInsights';
import { db, handleFirestoreError, OperationType } from './config';

function serializeTimestamp(value: unknown): string | null {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  return null;
}

function mapPersonalBudgetDoc(
  id: string,
  data: DocumentData
): PersistentBudget {
  return {
    id,
    scopeType: 'personal',
    ownerId: String(data.ownerId ?? ''),
    groupId: '',
    budgetKind: (data.budgetKind as BudgetKind) ?? 'category',
    category: (data.category as '' | ExpenseCategory) ?? '',
    limitMinor: Number(data.limitMinor ?? 0),
    currencyCode: 'INR',
    warningThresholdPercent: Number(data.warningThresholdPercent ?? 80),
    notes: typeof data.notes === 'string' && data.notes ? data.notes : undefined,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
  };
}

function mapGroupBudgetDoc(
  groupId: string,
  id: string,
  data: DocumentData
): PersistentBudget {
  return {
    id,
    scopeType: 'group',
    ownerId: String(data.createdBy ?? ''),
    groupId: String(data.groupId ?? groupId),
    budgetKind: (data.budgetKind as BudgetKind) ?? 'category',
    category: (data.category as '' | ExpenseCategory) ?? '',
    limitMinor: Number(data.limitMinor ?? 0),
    currencyCode: 'INR',
    warningThresholdPercent: Number(data.warningThresholdPercent ?? 80),
    notes: typeof data.notes === 'string' && data.notes ? data.notes : undefined,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
  };
}

function mapPersonalGoalDoc(
  id: string,
  data: DocumentData,
  ownerName: string
): PersistentGoal {
  return {
    id,
    scopeType: 'personal',
    ownerId: String(data.ownerId ?? ''),
    ownerName,
    groupId: '',
    name: String(data.name ?? ''),
    targetMinor: Number(data.targetMinor ?? 0),
    currentMinor: Number(data.currentMinor ?? 0),
    monthlyContributionMinor: Number(data.monthlyContributionMinor ?? 0),
    targetDate: String(data.targetDate ?? ''),
    status: (data.status as GoalStoredStatus) ?? 'active',
    currencyCode: 'INR',
    notes: typeof data.notes === 'string' && data.notes ? data.notes : undefined,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
  };
}

function mapGroupGoalDoc(
  groupId: string,
  id: string,
  data: DocumentData
): PersistentGoal {
  return {
    id,
    scopeType: 'group',
    ownerId: String(data.ownerId ?? ''),
    ownerName: String(data.ownerName ?? 'Member'),
    groupId: String(data.groupId ?? groupId),
    name: String(data.name ?? ''),
    targetMinor: Number(data.targetMinor ?? 0),
    currentMinor: Number(data.currentMinor ?? 0),
    monthlyContributionMinor: Number(data.monthlyContributionMinor ?? 0),
    targetDate: String(data.targetDate ?? ''),
    status: (data.status as GoalStoredStatus) ?? 'active',
    currencyCode: 'INR',
    notes: typeof data.notes === 'string' && data.notes ? data.notes : undefined,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
  };
}

// ------------------------------------------------------------------
// Subscriptions (bounded, single-field queries matching firestore.rules)
// ------------------------------------------------------------------

export function subscribePersonalBudgets(
  uid: string,
  onData: (budgets: PersistentBudget[]) => void,
  onError: (error: Error) => void
): () => void {
  const path = `users/${uid}/budgets`;
  const budgetsQuery = query(
    collection(db, 'users', uid, 'budgets'),
    where('ownerId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    budgetsQuery,
    (snapshot) => {
      const items = snapshot.docs.map((snap) =>
        mapPersonalBudgetDoc(snap.id, snap.data())
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeGroupBudgets(
  groupId: string,
  onData: (budgets: PersistentBudget[]) => void,
  onError: (error: Error) => void
): () => void {
  const path = `groups/${groupId}/budgets`;
  const budgetsQuery = query(
    collection(db, 'groups', groupId, 'budgets'),
    where('groupId', '==', groupId),
    limit(50)
  );

  return onSnapshot(
    budgetsQuery,
    (snapshot) => {
      const items = snapshot.docs.map((snap) =>
        mapGroupBudgetDoc(groupId, snap.id, snap.data())
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribePersonalGoals(
  uid: string,
  ownerName: string,
  onData: (goals: PersistentGoal[]) => void,
  onError: (error: Error) => void
): () => void {
  const path = `users/${uid}/goals`;
  const goalsQuery = query(
    collection(db, 'users', uid, 'goals'),
    where('ownerId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    goalsQuery,
    (snapshot) => {
      const items = snapshot.docs.map((snap) =>
        mapPersonalGoalDoc(snap.id, snap.data(), ownerName)
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeGroupGoals(
  groupId: string,
  onData: (goals: PersistentGoal[]) => void,
  onError: (error: Error) => void
): () => void {
  const path = `groups/${groupId}/goals`;
  const goalsQuery = query(
    collection(db, 'groups', groupId, 'goals'),
    where('groupId', '==', groupId),
    limit(50)
  );

  return onSnapshot(
    goalsQuery,
    (snapshot) => {
      const items = snapshot.docs.map((snap) =>
        mapGroupGoalDoc(groupId, snap.id, snap.data())
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// ------------------------------------------------------------------
// Personal Budget Mutations
// ------------------------------------------------------------------

export async function createPersonalBudget(
  uid: string,
  draft: BudgetFormDraft,
  existingBudgets: PersistentBudget[]
): Promise<string> {
  const validated = validateBudgetDraft(draft, existingBudgets);
  if (!validated.ok || !validated.value) {
    throw new Error(Object.values(validated.errors)[0] || 'Invalid budget details.');
  }

  const budgetRef = doc(collection(db, 'users', uid, 'budgets'));
  const path = `users/${uid}/budgets/${budgetRef.id}`;

  const payload: Record<string, unknown> = {
    ownerId: uid,
    budgetKind: validated.value.budgetKind,
    category: validated.value.category,
    limitMinor: validated.value.limitMinor,
    currencyCode: 'INR',
    warningThresholdPercent: validated.value.warningThresholdPercent,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (validated.value.notes) {
    payload.notes = validated.value.notes;
  }

  try {
    await setDoc(budgetRef, payload);
    return budgetRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePersonalBudget(
  uid: string,
  budgetId: string,
  draft: BudgetFormDraft,
  existingBudgets: PersistentBudget[]
): Promise<void> {
  const validated = validateBudgetDraft(draft, existingBudgets, budgetId);
  if (!validated.ok || !validated.value) {
    throw new Error(Object.values(validated.errors)[0] || 'Invalid budget details.');
  }

  const budgetRef = doc(db, 'users', uid, 'budgets', budgetId);
  const path = `users/${uid}/budgets/${budgetId}`;

  const payload: Record<string, unknown> = {
    budgetKind: validated.value.budgetKind,
    category: validated.value.category,
    limitMinor: validated.value.limitMinor,
    warningThresholdPercent: validated.value.warningThresholdPercent,
    notes: validated.value.notes ? validated.value.notes : deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(budgetRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePersonalBudget(
  uid: string,
  budgetId: string
): Promise<void> {
  const budgetRef = doc(db, 'users', uid, 'budgets', budgetId);
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await deleteDoc(budgetRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Group Budget Mutations (Owner-only enforced in firestore.rules)
// ------------------------------------------------------------------

export async function createGroupBudget(
  uid: string,
  groupId: string,
  draft: BudgetFormDraft,
  existingBudgets: PersistentBudget[]
): Promise<string> {
  const validated = validateBudgetDraft(draft, existingBudgets);
  if (!validated.ok || !validated.value) {
    throw new Error(Object.values(validated.errors)[0] || 'Invalid group budget details.');
  }

  const budgetRef = doc(collection(db, 'groups', groupId, 'budgets'));
  const path = `groups/${groupId}/budgets/${budgetRef.id}`;

  const payload: Record<string, unknown> = {
    groupId,
    createdBy: uid,
    budgetKind: validated.value.budgetKind,
    category: validated.value.category,
    limitMinor: validated.value.limitMinor,
    currencyCode: 'INR',
    warningThresholdPercent: validated.value.warningThresholdPercent,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (validated.value.notes) {
    payload.notes = validated.value.notes;
  }

  try {
    await setDoc(budgetRef, payload);
    return budgetRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGroupBudget(
  groupId: string,
  budgetId: string,
  draft: BudgetFormDraft,
  existingBudgets: PersistentBudget[]
): Promise<void> {
  const validated = validateBudgetDraft(draft, existingBudgets, budgetId);
  if (!validated.ok || !validated.value) {
    throw new Error(Object.values(validated.errors)[0] || 'Invalid group budget details.');
  }

  const budgetRef = doc(db, 'groups', groupId, 'budgets', budgetId);
  const path = `groups/${groupId}/budgets/${budgetId}`;

  const payload: Record<string, unknown> = {
    budgetKind: validated.value.budgetKind,
    category: validated.value.category,
    limitMinor: validated.value.limitMinor,
    warningThresholdPercent: validated.value.warningThresholdPercent,
    notes: validated.value.notes ? validated.value.notes : deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(budgetRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGroupBudget(
  groupId: string,
  budgetId: string
): Promise<void> {
  const budgetRef = doc(db, 'groups', groupId, 'budgets', budgetId);
  const path = `groups/${groupId}/budgets/${budgetId}`;
  try {
    await deleteDoc(budgetRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Personal Goal Mutations
// ------------------------------------------------------------------

export async function createPersonalGoal(
  uid: string,
  draft: GoalFormDraft
): Promise<string> {
  const validated = validateGoalDraft(draft);
  if (!validated.ok || !validated.value) {
    throw new Error(Object.values(validated.errors)[0] || 'Invalid goal details.');
  }

  const goalRef = doc(collection(db, 'users', uid, 'goals'));
  const path = `users/${uid}/goals/${goalRef.id}`;

  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: validated.value.name,
    targetMinor: validated.value.targetMinor,
    currentMinor: validated.value.currentMinor,
    monthlyContributionMinor: validated.value.monthlyContributionMinor,
    targetDate: validated.value.targetDate,
    status: validated.value.status,
    currencyCode: 'INR',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (validated.value.notes) {
    payload.notes = validated.value.notes;
  }

  try {
    await setDoc(goalRef, payload);
    return goalRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePersonalGoal(
  uid: string,
  goalId: string,
  draft: GoalFormDraft
): Promise<void> {
  const validated = validateGoalDraft(draft);
  if (!validated.ok || !validated.value) {
    throw new Error(Object.values(validated.errors)[0] || 'Invalid goal details.');
  }

  const goalRef = doc(db, 'users', uid, 'goals', goalId);
  const path = `users/${uid}/goals/${goalId}`;

  const payload: Record<string, unknown> = {
    name: validated.value.name,
    targetMinor: validated.value.targetMinor,
    currentMinor: validated.value.currentMinor,
    monthlyContributionMinor: validated.value.monthlyContributionMinor,
    targetDate: validated.value.targetDate,
    status: validated.value.status,
    notes: validated.value.notes ? validated.value.notes : deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(goalRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePersonalGoal(
  uid: string,
  goalId: string
): Promise<void> {
  const goalRef = doc(db, 'users', uid, 'goals', goalId);
  const path = `users/${uid}/goals/${goalId}`;
  try {
    await deleteDoc(goalRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Group Goal Mutations (Owner & Member write; Viewer read-only in rules)
// ------------------------------------------------------------------

export async function createGroupGoal(
  uid: string,
  ownerName: string,
  groupId: string,
  draft: GoalFormDraft
): Promise<string> {
  const validated = validateGoalDraft(draft);
  if (!validated.ok || !validated.value) {
    throw new Error(Object.values(validated.errors)[0] || 'Invalid group goal details.');
  }

  const goalRef = doc(collection(db, 'groups', groupId, 'goals'));
  const path = `groups/${groupId}/goals/${goalRef.id}`;

  const payload: Record<string, unknown> = {
    groupId,
    ownerId: uid,
    ownerName: ownerName.trim().slice(0, 80) || 'Member',
    name: validated.value.name,
    targetMinor: validated.value.targetMinor,
    currentMinor: validated.value.currentMinor,
    monthlyContributionMinor: validated.value.monthlyContributionMinor,
    targetDate: validated.value.targetDate,
    status: validated.value.status,
    currencyCode: 'INR',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (validated.value.notes) {
    payload.notes = validated.value.notes;
  }

  try {
    await setDoc(goalRef, payload);
    return goalRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGroupGoal(
  groupId: string,
  goalId: string,
  draft: GoalFormDraft
): Promise<void> {
  const validated = validateGoalDraft(draft);
  if (!validated.ok || !validated.value) {
    throw new Error(Object.values(validated.errors)[0] || 'Invalid group goal details.');
  }

  const goalRef = doc(db, 'groups', groupId, 'goals', goalId);
  const path = `groups/${groupId}/goals/${goalId}`;

  const payload: Record<string, unknown> = {
    name: validated.value.name,
    targetMinor: validated.value.targetMinor,
    currentMinor: validated.value.currentMinor,
    monthlyContributionMinor: validated.value.monthlyContributionMinor,
    targetDate: validated.value.targetDate,
    status: validated.value.status,
    notes: validated.value.notes ? validated.value.notes : deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(goalRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGroupGoal(
  groupId: string,
  goalId: string
): Promise<void> {
  const goalRef = doc(db, 'groups', groupId, 'goals', goalId);
  const path = `groups/${groupId}/goals/${goalId}`;
  try {
    await deleteDoc(goalRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
