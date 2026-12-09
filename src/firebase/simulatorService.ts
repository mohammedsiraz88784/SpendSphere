import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ExpenseCategory,
  SimulationBaselineSource,
  SimulationPeriodPreset,
  SimulationScenario,
  SimulationScopeType,
} from '../types/finance';
import {
  validateSimulationScenarioInput,
  type SimulationScenarioInput,
} from '../utils/financialSimulator';
import { OperationType, db, handleFirestoreError } from './config';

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

function mapSimulationDoc(
  id: string,
  uid: string,
  data: Record<string, unknown>
): SimulationScenario {
  const scopeType: SimulationScopeType =
    data.scopeType === 'group' ? 'group' : 'personal';
  const periodPreset: SimulationPeriodPreset =
    data.periodPreset === 'previous_month' ||
    data.periodPreset === 'last_3_months' ||
    data.periodPreset === 'last_6_months'
      ? data.periodPreset
      : 'current_month';
  const baselineSource: SimulationBaselineSource =
    data.baselineSource === 'actual_history' ||
    data.baselineSource === 'custom_input'
      ? data.baselineSource
      : 'illustrative_estimate';

  return {
    id,
    ownerId: String(data.ownerId ?? uid),
    name: String(data.name ?? 'Untitled Scenario'),
    scopeType,
    groupId: String(data.groupId ?? ''),
    groupName: String(data.groupName ?? ''),
    category: data.category as ExpenseCategory,
    periodPreset,
    baselineSource,
    baselineMonthlyMinor: Number.isInteger(data.baselineMonthlyMinor)
      ? (data.baselineMonthlyMinor as number)
      : Math.trunc(Number(data.baselineMonthlyMinor) || 0),
    reductionPercent: Number.isInteger(data.reductionPercent)
      ? (data.reductionPercent as number)
      : Math.trunc(Number(data.reductionPercent) || 0),
    monthlySavingsMinor: Number.isInteger(data.monthlySavingsMinor)
      ? (data.monthlySavingsMinor as number)
      : Math.trunc(Number(data.monthlySavingsMinor) || 0),
    annualSavingsMinor: Number.isInteger(data.annualSavingsMinor)
      ? (data.annualSavingsMinor as number)
      : Math.trunc(Number(data.annualSavingsMinor) || 0),
    revisedMonthlyMinor: Number.isInteger(data.revisedMonthlyMinor)
      ? (data.revisedMonthlyMinor as number)
      : Math.trunc(Number(data.revisedMonthlyMinor) || 0),
    currencyCode: 'INR',
    goalId: String(data.goalId ?? 'goal-emergency'),
    goalTitle: String(data.goalTitle ?? 'Savings Goal'),
    goalTargetMinor: Number.isInteger(data.goalTargetMinor)
      ? (data.goalTargetMinor as number)
      : Math.trunc(Number(data.goalTargetMinor) || 0),
    goalCurrentMinor: Number.isInteger(data.goalCurrentMinor)
      ? (data.goalCurrentMinor as number)
      : Math.trunc(Number(data.goalCurrentMinor) || 0),
    goalMonthlyContributionMinor: Number.isInteger(
      data.goalMonthlyContributionMinor
    )
      ? (data.goalMonthlyContributionMinor as number)
      : Math.trunc(Number(data.goalMonthlyContributionMinor) || 0),
    notes:
      typeof data.notes === 'string' && data.notes.trim() !== ''
        ? data.notes
        : undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

/**
 * Subscribes strictly to the signed-in user's own saved simulation scenarios.
 * Completely isolated from real expense collections (/expenses).
 */
export function subscribeUserSimulations(
  uid: string,
  onData: (scenarios: SimulationScenario[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `users/${uid}/simulations`;
  const q = query(
    collection(db, 'users', uid, 'simulations'),
    where('ownerId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        mapSimulationDoc(docSnap.id, uid, docSnap.data())
      );
      items.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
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

export async function createSimulationScenario(
  uid: string,
  input: SimulationScenarioInput
): Promise<string> {
  const validation = validateSimulationScenarioInput(input);
  if (!validation.ok) {
    throw new Error(
      Object.values(validation.errors)[0] || 'Invalid simulation scenario.'
    );
  }

  const collectionPath = `users/${uid}/simulations`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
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
    currencyCode: validation.data.currencyCode,
    goalId: validation.data.goalId,
    goalTitle: validation.data.goalTitle,
    goalTargetMinor: validation.data.goalTargetMinor,
    goalCurrentMinor: validation.data.goalCurrentMinor,
    goalMonthlyContributionMinor: validation.data.goalMonthlyContributionMinor,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (validation.data.notes !== '') {
    payload.notes = validation.data.notes;
  }

  try {
    const docRef = await addDoc(
      collection(db, 'users', uid, 'simulations'),
      payload
    );
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, collectionPath);
  }
}

export async function updateSimulationScenario(
  uid: string,
  scenarioId: string,
  input: SimulationScenarioInput
): Promise<void> {
  const validation = validateSimulationScenarioInput(input);
  if (!validation.ok) {
    throw new Error(
      Object.values(validation.errors)[0] || 'Invalid simulation scenario.'
    );
  }

  const docPath = `users/${uid}/simulations/${scenarioId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'simulations', scenarioId), {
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
      goalId: validation.data.goalId,
      goalTitle: validation.data.goalTitle,
      goalTargetMinor: validation.data.goalTargetMinor,
      goalCurrentMinor: validation.data.goalCurrentMinor,
      goalMonthlyContributionMinor: validation.data.goalMonthlyContributionMinor,
      notes: validation.data.notes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteSimulationScenario(
  uid: string,
  scenarioId: string
): Promise<void> {
  const docPath = `users/${uid}/simulations/${scenarioId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'simulations', scenarioId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
