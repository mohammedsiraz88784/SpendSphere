import { describe, expect, it } from 'vitest';
import type { GroupInvitation } from '../types/finance';
import {
  GROUP_CONSTRAINTS,
  buildInviteShareLink,
  canChangeMemberRole,
  canEditSharedExpense,
  canLeaveGroup,
  canManageGroup,
  canWriteGroupExpenses,
  evaluateInvitationEligibility,
  extractInviteToken,
  generateSecureInviteToken,
  validateGroupForm,
} from './groupValidation';

function makeActiveInvite(
  overrides: Partial<GroupInvitation> = {}
): GroupInvitation {
  const futureDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  return {
    token: 'AbCdEfGhIjKlMnOpQrStUvWxYz012345',
    groupId: 'grp_deshmukh_01',
    groupName: 'Deshmukh Family',
    groupKind: 'Family Household',
    role: 'member',
    status: 'active',
    invitedEmailLower: '',
    maxUses: 5,
    usedCount: 0,
    expiresAt: futureDate,
    createdBy: 'uid_owner_1',
    createdByName: 'Aarav Deshmukh',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Phase 3: Group creation validation & secure invitation tokens', () => {
  it('validates valid group creation input and converts monthly target to integer paise', () => {
    const result = validateGroupForm({
      name: 'Deshmukh Family',
      kind: 'Family Household',
      description: 'Monthly groceries, utilities, and outings',
      monthlyPoolTargetMajor: '45,000.50',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.name).toBe('Deshmukh Family');
      expect(result.data.kind).toBe('Family Household');
      expect(result.data.monthlyPoolTargetMinor).toBe(4500050);
      expect(Number.isInteger(result.data.monthlyPoolTargetMinor)).toBe(true);
    }
  });

  it('rejects empty group names, oversized names, and invalid monthly targets', () => {
    const emptyName = validateGroupForm({
      name: '   ',
      kind: 'Friends Circle',
      description: '',
      monthlyPoolTargetMajor: '0',
    });
    expect(emptyName.ok).toBe(false);

    const longName = validateGroupForm({
      name: 'A'.repeat(85),
      kind: 'Family Household',
      description: '',
      monthlyPoolTargetMajor: '',
    });
    expect(longName.ok).toBe(false);

    const negativeTarget = validateGroupForm({
      name: 'Goa Trip',
      kind: 'Friends Circle',
      description: '',
      monthlyPoolTargetMajor: '-500',
    });
    expect(negativeTarget.ok).toBe(false);
  });

  it('generates cryptographically random URL-safe invite tokens with high entropy and parses invite links', () => {
    const tokenA = generateSecureInviteToken(32);
    const tokenB = generateSecureInviteToken(32);

    expect(tokenA).toHaveLength(32);
    expect(tokenA).not.toBe(tokenB);
    expect(GROUP_CONSTRAINTS.inviteTokenPattern.test(tokenA)).toBe(true);

    const fullLink = buildInviteShareLink(tokenA, 'https://spendsphere.app');
    expect(fullLink).toBe(`https://spendsphere.app/#/family-hub?invite=${tokenA}`);
    expect(extractInviteToken(fullLink)).toBe(tokenA);
    expect(extractInviteToken(`  ${tokenA}  `)).toBe(tokenA);
  });
});

describe('Phase 3: Joining a group, invalid invitations, and expired invitations', () => {
  const caller = {
    uid: 'uid_member_2',
    email: 'meera@example.com',
    emailVerified: true,
    alreadyMemberGroupIds: [] as string[],
  };

  it('allows joining a group with a valid, active, unexpired open invitation', () => {
    const invite = makeActiveInvite();
    const result = evaluateInvitationEligibility(invite, caller);
    expect(result).toEqual({ eligible: true });
  });

  it('rejects missing/null (invalid) invitations', () => {
    const result = evaluateInvitationEligibility(null, caller);
    expect(result.eligible).toBe(false);
  });

  it('rejects expired invitations', () => {
    const expiredInvite = makeActiveInvite({
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const result = evaluateInvitationEligibility(expiredInvite, caller);
    expect(result.eligible).toBe(false);
    if (!result.eligible) {
      expect(result.reason.toLowerCase()).toContain('expired');
    }
  });

  it('rejects revoked invitations', () => {
    const revokedInvite = makeActiveInvite({ status: 'revoked' });
    const result = evaluateInvitationEligibility(revokedInvite, caller);
    expect(result.eligible).toBe(false);
    if (!result.eligible) {
      expect(result.reason.toLowerCase()).toContain('revoked');
    }
  });

  it('rejects exhausted or already-redeemed invitations', () => {
    const exhaustedInvite = makeActiveInvite({ maxUses: 1, usedCount: 1 });
    const result = evaluateInvitationEligibility(exhaustedInvite, caller);
    expect(result.eligible).toBe(false);
  });

  it('rejects duplicate membership when caller already belongs to the group', () => {
    const invite = makeActiveInvite();
    const result = evaluateInvitationEligibility(invite, {
      ...caller,
      alreadyMemberGroupIds: [invite.groupId],
    });
    expect(result.eligible).toBe(false);
    if (!result.eligible) {
      expect(result.reason.toLowerCase()).toContain('already a member');
    }
  });

  it('enforces verified email matching on email-restricted invitations', () => {
    const restrictedInvite = makeActiveInvite({
      invitedEmailLower: 'meera@example.com',
      maxUses: 1,
    });

    // Matching verified email succeeds
    expect(evaluateInvitationEligibility(restrictedInvite, caller)).toEqual({
      eligible: true,
    });

    // Matching UNVERIFIED email is blocked (prevents email spoofing)
    const unverifiedResult = evaluateInvitationEligibility(restrictedInvite, {
      ...caller,
      emailVerified: false,
    });
    expect(unverifiedResult.eligible).toBe(false);

    // Different verified email is blocked
    const wrongEmailResult = evaluateInvitationEligibility(restrictedInvite, {
      ...caller,
      email: 'intruder@example.com',
    });
    expect(wrongEmailResult.eligible).toBe(false);
  });
});

describe('Phase 3: Role restrictions (Owner, Member, Viewer)', () => {
  it('enforces Owner vs Member vs Viewer permissions for group management and expenses', () => {
    expect(canManageGroup('owner')).toBe(true);
    expect(canManageGroup('member')).toBe(false);
    expect(canManageGroup('viewer')).toBe(false);

    expect(canWriteGroupExpenses('owner')).toBe(true);
    expect(canWriteGroupExpenses('member')).toBe(true);
    expect(canWriteGroupExpenses('viewer')).toBe(false);

    expect(canLeaveGroup('owner')).toBe(false);
    expect(canLeaveGroup('member')).toBe(true);
    expect(canLeaveGroup('viewer')).toBe(true);
  });

  it('restricts editing shared expenses: Owner can edit any, Member only own, Viewer never', () => {
    const ownExpense = { ownerId: 'uid_member_2' };
    const otherExpense = { ownerId: 'uid_owner_1' };

    expect(canEditSharedExpense('owner', 'uid_owner_1', ownExpense)).toBe(true);
    expect(canEditSharedExpense('owner', 'uid_owner_1', otherExpense)).toBe(true);

    expect(canEditSharedExpense('member', 'uid_member_2', ownExpense)).toBe(true);
    expect(canEditSharedExpense('member', 'uid_member_2', otherExpense)).toBe(false);

    expect(canEditSharedExpense('viewer', 'uid_member_2', ownExpense)).toBe(false);
    expect(canEditSharedExpense('viewer', 'uid_viewer_3', otherExpense)).toBe(false);
  });

  it('prevents self-promotion to owner, demoting owner, or non-owners changing roles', () => {
    // Owner can toggle non-owner between member and viewer
    expect(
      canChangeMemberRole('owner', 'uid_owner', 'uid_m1', 'member', 'viewer')
    ).toBe(true);
    expect(
      canChangeMemberRole('owner', 'uid_owner', 'uid_m1', 'viewer', 'member')
    ).toBe(true);

    // Nobody can promote anyone (or themselves) to owner
    expect(
      canChangeMemberRole('member', 'uid_m1', 'uid_m1', 'member', 'owner')
    ).toBe(false);
    expect(
      canChangeMemberRole('viewer', 'uid_v1', 'uid_v1', 'viewer', 'owner')
    ).toBe(false);
    expect(
      canChangeMemberRole('owner', 'uid_owner', 'uid_m1', 'member', 'owner')
    ).toBe(false);

    // Owner cannot alter their own role; Members/Viewers cannot alter anyone's role
    expect(
      canChangeMemberRole('owner', 'uid_owner', 'uid_owner', 'owner', 'member')
    ).toBe(false);
    expect(
      canChangeMemberRole('member', 'uid_m1', 'uid_v1', 'viewer', 'member')
    ).toBe(false);
  });
});
