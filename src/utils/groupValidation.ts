import type {
  GroupInvitation,
  GroupKind,
  GroupRole,
  SharedGroupExpense,
} from '../types/finance';
import { MAX_EXPENSE_AMOUNT_MINOR, parseMajorToMinor } from './money';

export const GROUP_CONSTRAINTS = {
  nameMinLength: 1,
  nameMaxLength: 80,
  descriptionMaxLength: 200,
  inviteTokenMinLength: 24,
  inviteTokenMaxLength: 64,
  inviteTokenPattern: /^[a-zA-Z0-9_-]{24,64}$/,
  maxInviteDays: 30,
  minInviteDays: 1,
  maxInviteUses: 20,
} as const;

const TOKEN_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

/**
 * Generates a cryptographically strong, URL-safe random token (32 chars ~ 192 bits entropy).
 */
export function generateSecureInviteToken(length = 32): string {
  const safeLength = Math.max(
    GROUP_CONSTRAINTS.inviteTokenMinLength,
    Math.min(GROUP_CONSTRAINTS.inviteTokenMaxLength, length)
  );
  const bytes = new Uint8Array(safeLength);
  crypto.getRandomValues(bytes);
  let token = '';
  for (let i = 0; i < safeLength; i += 1) {
    token += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return token;
}

/**
 * Extracts a raw invitation token from either a pasted code or a full invite URL.
 */
export function extractInviteToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  const queryMatch = trimmed.match(/[?&]invite=([a-zA-Z0-9_-]+)/);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1];
  }
  return trimmed;
}

export function buildInviteShareLink(token: string, origin?: string): string {
  const baseOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${baseOrigin}/#/family-hub?invite=${encodeURIComponent(token)}`;
}

export interface GroupFormInput {
  name: string;
  kind: GroupKind;
  description: string;
  monthlyPoolTargetMajor: string;
}

export type GroupValidationResult =
  | {
      ok: true;
      data: {
        name: string;
        kind: GroupKind;
        description: string;
        monthlyPoolTargetMinor: number;
      };
    }
  | { ok: false; errors: Record<string, string> };

export function validateGroupForm(input: GroupFormInput): GroupValidationResult {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  const description = input.description.trim();

  if (name.length < GROUP_CONSTRAINTS.nameMinLength) {
    errors.name = 'Group name is required.';
  } else if (name.length > GROUP_CONSTRAINTS.nameMaxLength) {
    errors.name = `Group name must be ${GROUP_CONSTRAINTS.nameMaxLength} characters or fewer.`;
  }

  if (description.length > GROUP_CONSTRAINTS.descriptionMaxLength) {
    errors.description = `Description must be ${GROUP_CONSTRAINTS.descriptionMaxLength} characters or fewer.`;
  }

  if (input.kind !== 'Family Household' && input.kind !== 'Friends Circle') {
    errors.kind = 'Select either Family Household or Friends Circle.';
  }

  let monthlyPoolTargetMinor = 0;
  const targetClean = input.monthlyPoolTargetMajor.replace(/[₹,\s]/g, '').trim();
  if (targetClean !== '' && targetClean !== '0') {
    const parsed = parseMajorToMinor(targetClean);
    if (!parsed.ok) {
      errors.monthlyPoolTargetMajor = parsed.error;
    } else if (parsed.amountMinor > MAX_EXPENSE_AMOUNT_MINOR) {
      errors.monthlyPoolTargetMajor = 'Target cannot exceed ₹1,00,00,000.';
    } else {
      monthlyPoolTargetMinor = parsed.amountMinor;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      name,
      kind: input.kind,
      description,
      monthlyPoolTargetMinor,
    },
  };
}

export type InvitationEligibility =
  | { eligible: true }
  | { eligible: false; reason: string };

/**
 * Evaluates whether an invitation document can be redeemed by the current caller.
 * Mirrors the exact server-side Firestore security rule checks for immediate UX feedback.
 */
export function evaluateInvitationEligibility(
  invite: GroupInvitation | null,
  caller: {
    uid: string;
    email: string | null;
    emailVerified: boolean;
    alreadyMemberGroupIds: string[];
  },
  now: Date = new Date()
): InvitationEligibility {
  if (!invite) {
    return {
      eligible: false,
      reason: 'Invitation code is invalid or you do not have permission to view it.',
    };
  }

  if (caller.alreadyMemberGroupIds.includes(invite.groupId)) {
    return {
      eligible: false,
      reason: `You are already a member of ${invite.groupName}.`,
    };
  }

  if (invite.status === 'revoked') {
    return {
      eligible: false,
      reason: 'This invitation was revoked by the group owner.',
    };
  }

  if (invite.status === 'redeemed' || invite.usedCount >= invite.maxUses) {
    return {
      eligible: false,
      reason: 'This invitation has already reached its maximum number of uses.',
    };
  }

  const expiresDate = new Date(invite.expiresAt);
  if (Number.isNaN(expiresDate.getTime()) || expiresDate.getTime() <= now.getTime()) {
    return {
      eligible: false,
      reason: 'This invitation has expired. Ask the group owner to generate a new one.',
    };
  }

  if (invite.invitedEmailLower) {
    if (!caller.emailVerified) {
      return {
        eligible: false,
        reason:
          'This email-restricted invitation requires a verified email address. Verify your email in Settings or ask the owner for an open invite code.',
      };
    }
    if (!caller.email || caller.email.toLowerCase() !== invite.invitedEmailLower) {
      return {
        eligible: false,
        reason: `This invitation is restricted to ${invite.invitedEmailLower}.`,
      };
    }
  }

  return { eligible: true };
}

// ------------------------------------------------------------------
// RBAC Helper Functions (UI mirrors; Firestore Rules enforce authoritatively)
// ------------------------------------------------------------------

export function canManageGroup(role: GroupRole | null | undefined): boolean {
  return role === 'owner';
}

export function canWriteGroupExpenses(role: GroupRole | null | undefined): boolean {
  return role === 'owner' || role === 'member';
}

export function canEditSharedExpense(
  role: GroupRole | null | undefined,
  callerUid: string | null | undefined,
  expense: Pick<SharedGroupExpense, 'ownerId'>
): boolean {
  if (!callerUid || !role) return false;
  if (role === 'owner') return true;
  if (role === 'member') return expense.ownerId === callerUid;
  return false; // Viewers can never edit or delete expenses
}

export function canLeaveGroup(role: GroupRole | null | undefined): boolean {
  return role === 'member' || role === 'viewer';
}

export function canChangeMemberRole(
  callerRole: GroupRole | null | undefined,
  callerUid: string,
  targetUserId: string,
  targetCurrentRole: GroupRole,
  nextRole: GroupRole
): boolean {
  if (callerRole !== 'owner') return false;
  if (callerUid === targetUserId) return false; // Cannot change own role
  if (targetCurrentRole === 'owner') return false; // Cannot demote owner
  if (nextRole === 'owner') return false; // Cannot promote to owner
  return nextRole === 'member' || nextRole === 'viewer';
}

export function getRoleLabel(role: GroupRole): string {
  if (role === 'owner') return 'Owner';
  if (role === 'member') return 'Member';
  return 'Viewer';
}
