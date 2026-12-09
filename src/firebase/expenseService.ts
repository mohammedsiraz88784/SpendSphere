import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  AppSettings,
  ExpenseCategory,
  ExpenseVisibility,
  NumberingStyle,
  PaymentMethod,
  PersonalExpense,
  PersonalExpenseDraft,
} from '../types/finance';
import { validateExpenseDraft } from '../utils/expenseAnalytics';
import { OperationType, db, handleFirestoreError } from './config';

const MAX_PERSONAL_EXPENSES_LIMIT = 250;

function timestampToIso(value: unknown): string | null {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

export interface PersistedUserPreferences {
  displayName: string;
  householdName: string;
  numberingStyle: NumberingStyle;
  cycleStartDay: number;
  budgetWarningThreshold: number;
}

/**
 * Ensures /users/{uid} exists before any personal expense is created,
 * satisfying the Firestore Master Gate invariant without storing PII.
 */
export async function ensureUserProfile(
  user: User,
  defaults: AppSettings
): Promise<PersistedUserPreferences> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (existingSnap.exists()) {
    const data = existingSnap.data();
    return {
      displayName:
        typeof data.displayName === 'string' && data.displayName.trim()
          ? data.displayName
          : defaults.displayName,
      householdName:
        typeof data.householdName === 'string' && data.householdName.trim()
          ? data.householdName
          : defaults.householdName,
      numberingStyle:
        data.numberingStyle === 'international' ? 'international' : 'indian',
      cycleStartDay:
        typeof data.cycleStartDay === 'number' &&
        data.cycleStartDay >= 1 &&
        data.cycleStartDay <= 28
          ? Math.trunc(data.cycleStartDay)
          : defaults.cycleStartDay,
      budgetWarningThreshold:
        typeof data.budgetWarningThreshold === 'number' &&
        data.budgetWarningThreshold >= 50 &&
        data.budgetWarningThreshold <= 100
          ? Math.trunc(data.budgetWarningThreshold)
          : defaults.budgetWarningThreshold,
    };
  }

  const safeDisplayName = (user.displayName || defaults.displayName || 'SpendSphere Member')
    .trim()
    .slice(0, 80);
  const safeHouseholdName = (defaults.householdName || 'My Household')
    .trim()
    .slice(0, 80);

  const payload = {
    uid: user.uid,
    displayName: safeDisplayName,
    householdName: safeHouseholdName,
    numberingStyle: defaults.numberingStyle,
    cycleStartDay: Math.min(28, Math.max(1, Math.trunc(defaults.cycleStartDay))),
    budgetWarningThreshold: Math.min(
      100,
      Math.max(50, Math.trunc(defaults.budgetWarningThreshold))
    ),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  return {
    displayName: safeDisplayName,
    householdName: safeHouseholdName,
    numberingStyle: payload.numberingStyle,
    cycleStartDay: payload.cycleStartDay,
    budgetWarningThreshold: payload.budgetWarningThreshold,
  };
}

export async function updateUserProfilePreferences(
  uid: string,
  prefs: PersistedUserPreferences
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    await updateDoc(userRef, {
      displayName: prefs.displayName.trim().slice(0, 80),
      householdName: prefs.householdName.trim().slice(0, 80),
      numberingStyle: prefs.numberingStyle,
      cycleStartDay: Math.min(28, Math.max(1, Math.trunc(prefs.cycleStartDay))),
      budgetWarningThreshold: Math.min(
        100,
        Math.max(50, Math.trunc(prefs.budgetWarningThreshold))
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

/**
 * Live owner-scoped subscription to /users/{uid}/expenses.
 * Explicitly includes where('ownerId', '==', uid) so Firestore rules prove
 * every returned document belongs to the authenticated user.
 */
export function subscribePersonalExpenses(
  uid: string,
  onData: (expenses: PersonalExpense[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const collectionPath = `users/${uid}/expenses`;
  const expensesRef = collection(db, 'users', uid, 'expenses');
  const scopedQuery = query(
    expensesRef,
    where('ownerId', '==', uid),
    limit(MAX_PERSONAL_EXPENSES_LIMIT)
  );

  return onSnapshot(
    scopedQuery,
    (snapshot) => {
      const items: PersonalExpense[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(data.ownerId ?? uid),
          amountMinor: Number.isInteger(data.amountMinor)
            ? data.amountMinor
            : Math.trunc(Number(data.amountMinor) || 0),
          currencyCode: 'INR',
          category: data.category as ExpenseCategory,
          description: String(data.description ?? ''),
          expenseDate: String(data.expenseDate ?? ''),
          paymentMethod: data.paymentMethod as PaymentMethod,
          merchant:
            typeof data.merchant === 'string' && data.merchant.trim() !== ''
              ? data.merchant
              : undefined,
          visibility:
            data.visibility === 'household_ready' ? 'household_ready' : 'private',
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });

      items.sort((a, b) => {
        const dateCmp = b.expenseDate.localeCompare(a.expenseDate);
        if (dateCmp !== 0) return dateCmp;
        return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Validates and creates a new persistent personal expense in Firestore.
 */
export async function createPersonalExpense(
  uid: string,
  draft: PersonalExpenseDraft
): Promise<string> {
  const validation = validateExpenseDraft(draft);
  if (!validation.ok) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid expense details.';
    throw new Error(firstError);
  }

  const collectionPath = `users/${uid}/expenses`;
  const expensesRef = collection(db, 'users', uid, 'expenses');

  const payload: Record<string, unknown> = {
    ownerId: uid,
    amountMinor: validation.data.amountMinor,
    currencyCode: validation.data.currencyCode,
    category: validation.data.category,
    description: validation.data.description,
    expenseDate: validation.data.expenseDate,
    paymentMethod: validation.data.paymentMethod,
    visibility: validation.data.visibility,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (validation.data.merchant !== '') {
    payload.merchant = validation.data.merchant;
  }

  try {
    const docRef = await addDoc(expensesRef, payload);
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, collectionPath);
  }
}

/**
 * Validates and updates an existing persistent personal expense in Firestore.
 * Only sends explicitly mutable fields + serverTimestamp() for updatedAt.
 */
export async function updatePersonalExpense(
  uid: string,
  expenseId: string,
  draft: PersonalExpenseDraft
): Promise<void> {
  const validation = validateExpenseDraft(draft);
  if (!validation.ok) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid expense details.';
    throw new Error(firstError);
  }

  const docPath = `users/${uid}/expenses/${expenseId}`;
  const expenseRef = doc(db, 'users', uid, 'expenses', expenseId);

  try {
    await updateDoc(expenseRef, {
      amountMinor: validation.data.amountMinor,
      category: validation.data.category,
      description: validation.data.description,
      expenseDate: validation.data.expenseDate,
      paymentMethod: validation.data.paymentMethod,
      merchant: validation.data.merchant,
      visibility: validation.data.visibility,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

/**
 * Deletes an owner-scoped personal expense from Firestore.
 */
export async function deletePersonalExpense(
  uid: string,
  expenseId: string
): Promise<void> {
  const docPath = `users/${uid}/expenses/${expenseId}`;
  const expenseRef = doc(db, 'users', uid, 'expenses', expenseId);

  try {
    await deleteDoc(expenseRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function getVisibilityLabel(visibility: ExpenseVisibility): string {
  return visibility === 'household_ready'
    ? 'Household Ready (Private in Phase 2)'
    : 'Private (Only Me)';
}
