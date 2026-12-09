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
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ExpenseCategory,
  ExpenseGroup,
  GroupInvitation,
  GroupKind,
  GroupMemberRecord,
  GroupRole,
  PaymentMethod,
  PersonalExpenseDraft,
  SharedGroupExpense,
  UserGroupMembership,
} from '../types/finance';
import { validateExpenseDraft } from '../utils/expenseAnalytics';
import {
  GROUP_CONSTRAINTS,
  evaluateInvitationEligibility,
  generateSecureInviteToken,
  validateGroupForm,
  type GroupFormInput,
} from '../utils/groupValidation';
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

function mapGroupDoc(id: string, data: Record<string, unknown>): ExpenseGroup {
  return {
    id,
    name: String(data.name ?? 'Untitled Group'),
    kind:
      data.kind === 'Friends Circle' ? 'Friends Circle' : 'Family Household',
    description:
      typeof data.description === 'string' && data.description.trim() !== ''
        ? data.description
        : undefined,
    currencyCode: 'INR',
    monthlyPoolTargetMinor: Number.isInteger(data.monthlyPoolTargetMinor)
      ? (data.monthlyPoolTargetMinor as number)
      : 0,
    ownerId: String(data.ownerId ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapInvitationDoc(
  token: string,
  data: Record<string, unknown>
): GroupInvitation {
  return {
    token,
    groupId: String(data.groupId ?? ''),
    groupName: String(data.groupName ?? ''),
    groupKind:
      data.groupKind === 'Friends Circle'
        ? 'Friends Circle'
        : 'Family Household',
    role: data.role === 'viewer' ? 'viewer' : 'member',
    status:
      data.status === 'revoked'
        ? 'revoked'
        : data.status === 'redeemed'
        ? 'redeemed'
        : 'active',
    invitedEmailLower: String(data.invitedEmailLower ?? ''),
    maxUses: typeof data.maxUses === 'number' ? Math.trunc(data.maxUses) : 1,
    usedCount:
      typeof data.usedCount === 'number' ? Math.trunc(data.usedCount) : 0,
    expiresAt: timestampToIso(data.expiresAt) ?? new Date(0).toISOString(),
    createdBy: String(data.createdBy ?? ''),
    createdByName: String(data.createdByName ?? 'Group Owner'),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

// ------------------------------------------------------------------
// Real-time Subscriptions (Owner/Member Scoped & Bounded)
// ------------------------------------------------------------------

export function subscribeUserMemberships(
  uid: string,
  onData: (memberships: UserGroupMembership[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `users/${uid}/memberships`;
  const q = query(
    collection(db, 'users', uid, 'memberships'),
    where('userId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: UserGroupMembership[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          userId: String(data.userId ?? uid),
          groupId: String(data.groupId ?? docSnap.id),
          groupName: String(data.groupName ?? 'Untitled Group'),
          groupKind:
            data.groupKind === 'Friends Circle'
              ? 'Friends Circle'
              : 'Family Household',
          role:
            data.role === 'owner'
              ? 'owner'
              : data.role === 'viewer'
              ? 'viewer'
              : 'member',
          joinedAt: timestampToIso(data.joinedAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      items.sort((a, b) => (a.joinedAt ?? '').localeCompare(b.joinedAt ?? ''));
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

export function subscribeGroupDetails(
  groupId: string,
  onData: (group: ExpenseGroup | null) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `groups/${groupId}`;
  return onSnapshot(
    doc(db, 'groups', groupId),
    (docSnap) => {
      if (!docSnap.exists()) {
        onData(null);
        return;
      }
      onData(mapGroupDoc(docSnap.id, docSnap.data()));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeGroupMembers(
  groupId: string,
  onData: (members: GroupMemberRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `groups/${groupId}/members`;
  const q = query(
    collection(db, 'groups', groupId, 'members'),
    where('groupId', '==', groupId),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: GroupMemberRecord[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          userId: String(data.userId ?? docSnap.id),
          groupId: String(data.groupId ?? groupId),
          displayName: String(data.displayName ?? 'Member'),
          role:
            data.role === 'owner'
              ? 'owner'
              : data.role === 'viewer'
              ? 'viewer'
              : 'member',
          invitedBy: String(data.invitedBy ?? ''),
          inviteToken:
            typeof data.inviteToken === 'string' ? data.inviteToken : undefined,
          joinedAt: timestampToIso(data.joinedAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });

      const roleWeight: Record<GroupRole, number> = {
        owner: 0,
        member: 1,
        viewer: 2,
      };
      items.sort(
        (a, b) =>
          roleWeight[a.role] - roleWeight[b.role] ||
          a.displayName.localeCompare(b.displayName)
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

export function subscribeGroupExpenses(
  groupId: string,
  onData: (expenses: SharedGroupExpense[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `groups/${groupId}/expenses`;
  const q = query(
    collection(db, 'groups', groupId, 'expenses'),
    where('groupId', '==', groupId),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SharedGroupExpense[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(data.ownerId ?? ''),
          ownerName: String(data.ownerName ?? 'Member'),
          groupId: String(data.groupId ?? groupId),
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
          visibility: 'group_shared',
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
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeOwnerGroupInvitations(
  uid: string,
  groupId: string,
  onData: (invitations: GroupInvitation[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = 'invitations';
  const q = query(
    collection(db, 'invitations'),
    where('createdBy', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => mapInvitationDoc(docSnap.id, docSnap.data()))
        .filter((invite) => invite.groupId === groupId)
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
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
// Group Management Mutations (Atomic Batches)
// ------------------------------------------------------------------

export async function createGroup(
  uid: string,
  displayName: string,
  input: GroupFormInput
): Promise<string> {
  const validation = validateGroupForm(input);
  if (!validation.ok) {
    throw new Error(Object.values(validation.errors)[0] || 'Invalid group details.');
  }

  const groupRef = doc(collection(db, 'groups'));
  const groupId = groupRef.id;
  const safeDisplayName = (displayName.trim() || 'Group Owner').slice(0, 80);

  const batch = writeBatch(db);

  const groupPayload: Record<string, unknown> = {
    name: validation.data.name,
    kind: validation.data.kind,
    currencyCode: 'INR',
    monthlyPoolTargetMinor: validation.data.monthlyPoolTargetMinor,
    ownerId: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (validation.data.description !== '') {
    groupPayload.description = validation.data.description;
  }

  batch.set(groupRef, groupPayload);

  batch.set(doc(db, 'groups', groupId, 'members', uid), {
    userId: uid,
    groupId,
    displayName: safeDisplayName,
    role: 'owner',
    invitedBy: uid,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'memberships', groupId), {
    userId: uid,
    groupId,
    groupName: validation.data.name,
    groupKind: validation.data.kind,
    role: 'owner',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return groupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${groupId}`);
  }
}

export async function updateGroupSettings(
  groupId: string,
  members: GroupMemberRecord[],
  input: GroupFormInput
): Promise<void> {
  const validation = validateGroupForm(input);
  if (!validation.ok) {
    throw new Error(Object.values(validation.errors)[0] || 'Invalid group settings.');
  }

  const batch = writeBatch(db);

  batch.update(doc(db, 'groups', groupId), {
    name: validation.data.name,
    kind: validation.data.kind,
    description: validation.data.description,
    monthlyPoolTargetMinor: validation.data.monthlyPoolTargetMinor,
    updatedAt: serverTimestamp(),
  });

  for (const member of members) {
    batch.update(doc(db, 'users', member.userId, 'memberships', groupId), {
      groupName: validation.data.name,
      groupKind: validation.data.kind,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
  }
}

export async function updateMemberRole(
  groupId: string,
  targetUserId: string,
  nextRole: 'member' | 'viewer',
  groupMeta: { name: string; kind: GroupKind }
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', groupId, 'members', targetUserId), {
    role: nextRole,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', targetUserId, 'memberships', groupId), {
    role: nextRole,
    groupName: groupMeta.name,
    groupKind: groupMeta.kind,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `groups/${groupId}/members/${targetUserId}`
    );
  }
}

export async function syncMemberDisplayNameAcrossGroups(
  uid: string,
  groupIds: string[],
  displayName: string
): Promise<void> {
  const safeName = displayName.trim().slice(0, 80);
  if (!safeName || groupIds.length === 0) return;

  const batch = writeBatch(db);
  for (const groupId of groupIds) {
    batch.update(doc(db, 'groups', groupId, 'members', uid), {
      displayName: safeName,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `groups/*/members/${uid}`
    );
  }
}

export async function removeGroupMember(
  groupId: string,
  targetUserId: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', groupId, 'members', targetUserId));
  batch.delete(doc(db, 'users', targetUserId, 'memberships', groupId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `groups/${groupId}/members/${targetUserId}`
    );
  }
}

export async function leaveGroup(uid: string, groupId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', groupId, 'members', uid));
  batch.delete(doc(db, 'users', uid, 'memberships', groupId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `groups/${groupId}/members/${uid}`
    );
  }
}

// ------------------------------------------------------------------
// Secure Invitation Lifecycle
// ------------------------------------------------------------------

export async function createGroupInvitation(
  uid: string,
  creatorDisplayName: string,
  group: Pick<ExpenseGroup, 'id' | 'name' | 'kind'>,
  options: {
    role: 'member' | 'viewer';
    invitedEmail?: string;
    expiresInDays: number;
    maxUses: number;
  }
): Promise<GroupInvitation> {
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
    throw new Error('Enter a valid email address or leave blank for an open link/code.');
  }

  const expiresDate = new Date(Date.now() + clampedDays * 24 * 60 * 60 * 1000);
  const safeCreatorName = (creatorDisplayName.trim() || 'Group Owner').slice(0, 80);

  const payload = {
    token,
    groupId: group.id,
    groupName: group.name,
    groupKind: group.kind as GroupKind,
    role: options.role,
    status: 'active' as const,
    invitedEmailLower,
    maxUses: invitedEmailLower ? 1 : clampedUses,
    usedCount: 0,
    expiresAt: Timestamp.fromDate(expiresDate),
    createdBy: uid,
    createdByName: safeCreatorName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'invitations', token), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invitations/${token}`);
  }

  return {
    token,
    groupId: group.id,
    groupName: group.name,
    groupKind: group.kind,
    role: options.role,
    status: 'active',
    invitedEmailLower,
    maxUses: payload.maxUses,
    usedCount: 0,
    expiresAt: expiresDate.toISOString(),
    createdBy: uid,
    createdByName: safeCreatorName,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function revokeGroupInvitation(token: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'invitations', token), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invitations/${token}`);
  }
}

export async function lookupInvitationByToken(
  token: string
): Promise<GroupInvitation | null> {
  if (!GROUP_CONSTRAINTS.inviteTokenPattern.test(token)) {
    return null;
  }
  try {
    const snap = await getDoc(doc(db, 'invitations', token));
    if (!snap.exists()) return null;
    return mapInvitationDoc(snap.id, snap.data());
  } catch (error) {
    // Permission denied means invite is restricted to a different email or invalid
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('permission')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, `invitations/${token}`);
  }
}

export async function joinGroupWithInvitation(
  caller: {
    uid: string;
    displayName: string;
    email: string | null;
    emailVerified: boolean;
    alreadyMemberGroupIds: string[];
  },
  token: string
): Promise<GroupInvitation> {
  if (!GROUP_CONSTRAINTS.inviteTokenPattern.test(token)) {
    throw new Error('Invalid invitation code format.');
  }

  const invite = await lookupInvitationByToken(token);
  const check = evaluateInvitationEligibility(invite, caller);
  if (!check.eligible || !invite) {
    throw new Error(
      check.eligible ? 'Invalid invitation.' : check.reason
    );
  }

  const nextUsedCount = invite.usedCount + 1;
  const nextStatus = nextUsedCount >= invite.maxUses ? 'redeemed' : 'active';
  const safeDisplayName = (caller.displayName.trim() || 'SpendSphere Member').slice(
    0,
    80
  );

  const batch = writeBatch(db);

  batch.set(doc(db, 'groups', invite.groupId, 'members', caller.uid), {
    userId: caller.uid,
    groupId: invite.groupId,
    displayName: safeDisplayName,
    role: invite.role,
    invitedBy: invite.createdBy,
    inviteToken: invite.token,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'invitations', invite.token), {
    usedCount: nextUsedCount,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', caller.uid, 'memberships', invite.groupId), {
    userId: caller.uid,
    groupId: invite.groupId,
    groupName: invite.groupName,
    groupKind: invite.groupKind,
    role: invite.role,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return invite;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `groups/${invite.groupId}/members/${caller.uid}`
    );
  }
}

// ------------------------------------------------------------------
// Shared Group Expense CRUD (Explicitly Scoped to Single Group)
// ------------------------------------------------------------------

export async function createSharedGroupExpense(
  uid: string,
  ownerName: string,
  groupId: string,
  draft: PersonalExpenseDraft
): Promise<string> {
  const validation = validateExpenseDraft(draft);
  if (!validation.ok) {
    throw new Error(
      Object.values(validation.errors)[0] || 'Invalid shared expense details.'
    );
  }

  const collectionPath = `groups/${groupId}/expenses`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    ownerName: (ownerName.trim() || 'Group Member').slice(0, 80),
    groupId,
    amountMinor: validation.data.amountMinor,
    currencyCode: validation.data.currencyCode,
    category: validation.data.category,
    description: validation.data.description,
    expenseDate: validation.data.expenseDate,
    paymentMethod: validation.data.paymentMethod,
    visibility: 'group_shared',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (validation.data.merchant !== '') {
    payload.merchant = validation.data.merchant;
  }

  try {
    const docRef = await addDoc(collection(db, 'groups', groupId, 'expenses'), payload);
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, collectionPath);
  }
}

export async function updateSharedGroupExpense(
  groupId: string,
  expenseId: string,
  draft: PersonalExpenseDraft
): Promise<void> {
  const validation = validateExpenseDraft(draft);
  if (!validation.ok) {
    throw new Error(
      Object.values(validation.errors)[0] || 'Invalid shared expense details.'
    );
  }

  const docPath = `groups/${groupId}/expenses/${expenseId}`;
  try {
    await updateDoc(doc(db, 'groups', groupId, 'expenses', expenseId), {
      amountMinor: validation.data.amountMinor,
      category: validation.data.category,
      description: validation.data.description,
      expenseDate: validation.data.expenseDate,
      paymentMethod: validation.data.paymentMethod,
      merchant: validation.data.merchant,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteSharedGroupExpense(
  groupId: string,
  expenseId: string
): Promise<void> {
  const docPath = `groups/${groupId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'groups', groupId, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
