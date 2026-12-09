import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rulesSource = fs.readFileSync(
  path.resolve(__dirname, 'firestore.rules'),
  'utf8'
);

describe('Firestore Security Rules — Phase 2 & Phase 3 Authorization & Dirty Dozen Verification', () => {
  it('enforces rules_version 2 and default-deny catch-all first', () => {
    expect(rulesSource).toContain("rules_version = '2';");
    expect(rulesSource).toMatch(
      /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/
    );
  });

  it('isolates private personal expenses strictly to their owner UID (never accessible to group members)', () => {
    expect(rulesSource).toContain('request.auth.uid == userId');
    expect(rulesSource).toContain('data.ownerId == request.auth.uid');
    expect(rulesSource).toContain('data.ownerId == userId');
    expect(rulesSource).toMatch(/match \/users\/\{userId\}[\s\S]*allow list: if false;/);
    expect(rulesSource).toMatch(
      /match \/expenses\/\{expenseId\}[\s\S]*allow get: if isValidId\(userId\)\s*&& isValidId\(expenseId\)\s*&& isOwner\(userId\)\s*&& \(resource == null \|\| existing\(\)\.ownerId == request\.auth\.uid\);/
    );
    expect(rulesSource).toMatch(
      /match \/expenses\/\{expenseId\}[\s\S]*allow list: if isValidId\(userId\)\s*&& isOwner\(userId\)\s*&& existing\(\)\.ownerId == request\.auth\.uid;/
    );
  });

  it('blocks unauthorized access to groups: forbids global listing and requires canonical membership for reads', () => {
    expect(rulesSource).toMatch(
      /match \/groups\/\{groupId\}[\s\S]*allow get: if isValidId\(groupId\) && isGroupMember\(groupId\);/
    );
    expect(rulesSource).toMatch(/match \/groups\/\{groupId\}[\s\S]*allow list: if false;/);
    expect(rulesSource).toContain(
      'return isSignedIn() && exists(memberDocPath(groupId, request.auth.uid));'
    );
  });

  it('enforces role restrictions: Owners manage group/roles, Members write own expenses, Viewers are read-only, no self-promotion to owner', () => {
    expect(rulesSource).toContain(
      "return isGroupMember(groupId) && getCallerGroupRole(groupId) == 'owner';"
    );
    expect(rulesSource).toContain(
      "return isGroupMember(groupId) && getCallerGroupRole(groupId) in ['owner', 'member'];"
    );
    // Role update strictly requires caller is owner, target is not self, target is not owner, and new role is member/viewer
    expect(rulesSource).toContain('isGroupOwner(groupId)');
    expect(rulesSource).toContain('memberId != request.auth.uid');
    expect(rulesSource).toContain("existing().role != 'owner'");
    expect(rulesSource).toContain('isValidInviteRole(incoming().role)');
    // Self profile update in group cannot change role
    expect(rulesSource).toContain('incoming().role == existing().role');
    // Shared expense create/update/delete enforces canWriteGroupExpense + ownerId/groupOwner check
    expect(rulesSource).toContain('canWriteGroupExpense(groupId)');
    expect(rulesSource).toContain(
      '(existing().ownerId == request.auth.uid || isGroupOwner(groupId))'
    );
  });

  it('blocks invalid, expired, revoked, exhausted, or email-spoofed invitations', () => {
    expect(rulesSource).toContain(
      "token.size() >= 24 && token.size() <= 64 && token.matches('^[a-zA-Z0-9_\\\\-]+$')"
    );
    expect(rulesSource).toContain("data.status == 'active'");
    expect(rulesSource).toContain('data.expiresAt > request.time');
    expect(rulesSource).toContain('data.usedCount');
    expect(rulesSource).toContain('request.auth.token.email_verified == true');
    expect(rulesSource).toContain(
      'invite.invitedEmailLower == request.auth.token.email.lower()'
    );
    // Invitations cannot be globally listed; only creator can list their own
    expect(rulesSource).toMatch(
      /match \/invitations\/\{token\}[\s\S]*allow list: if isSignedIn\(\) && existing\(\)\.createdBy == request\.auth\.uid;/
    );
    // Atomic increment on redemption
    expect(rulesSource).toContain('incoming().usedCount == existing().usedCount + 1');
  });

  it('prevents forged user membership indexes by binding to canonical /groups/{groupId}/members/{uid}', () => {
    expect(rulesSource).toContain(
      'existsAfter(/databases/$(database)/documents/groups/$(groupId))'
    );
    expect(rulesSource).toContain('existsAfter(memberDocPath(groupId, userId))');
    expect(rulesSource).toContain(
      'getAfter(memberDocPath(groupId, userId)).data.role == incoming().role'
    );
    expect(rulesSource).toContain('!existsAfter(memberDocPath(groupId, userId))');
  });

  it('enforces integer minor currency units (paise), INR currency code, strict field whitelists, and server timestamps', () => {
    expect(rulesSource).toContain('data.amountMinor is int');
    expect(rulesSource).toContain('data.amountMinor > 0');
    expect(rulesSource).toContain('data.amountMinor <= 1000000000');
    expect(rulesSource).toContain("data.currencyCode == 'INR'");
    expect(rulesSource).toContain('data.keys().hasAll(');
    expect(rulesSource).toContain('data.keys().hasOnly(');
    expect(rulesSource).toContain('incoming().createdAt == request.time');
    expect(rulesSource).toContain('incoming().updatedAt == request.time');
    expect(rulesSource).toContain("data.visibility == 'group_shared'");
  });

  it('isolates saved Phase 5 simulation scenarios to their owner and enforces mathematical & group-membership invariants', () => {
    expect(rulesSource).toContain('function isValidSimulationScenario(data, userId)');
    expect(rulesSource).toMatch(
      /match \/simulations\/\{scenarioId\}[\s\S]*allow get: if isValidId\(userId\)\s*&& isValidId\(scenarioId\)\s*&& isOwner\(userId\)\s*&& \(resource == null \|\| existing\(\)\.ownerId == request\.auth\.uid\);/
    );
    expect(rulesSource).toMatch(
      /match \/simulations\/\{scenarioId\}[\s\S]*allow list: if isValidId\(userId\)\s*&& isOwner\(userId\)\s*&& existing\(\)\.ownerId == request\.auth\.uid;/
    );
    expect(rulesSource).toContain(
      'data.revisedMonthlyMinor + data.monthlySavingsMinor == data.baselineMonthlyMinor'
    );
    expect(rulesSource).toContain(
      'data.annualSavingsMinor == data.monthlySavingsMinor * 12'
    );
    expect(rulesSource).toContain(
      "(incoming().scopeType == 'personal' || isGroupMember(incoming().groupId))"
    );
  });

  it('isolates personal Phase 6 budgets and goals strictly to their owner UID', () => {
    expect(rulesSource).toContain('function isValidPersonalBudget(data, userId)');
    expect(rulesSource).toContain('function isValidPersonalGoal(data, userId)');
    expect(rulesSource).toMatch(
      /match \/budgets\/\{budgetId\}[\s\S]*allow get: if isValidId\(userId\)\s*&& isValidId\(budgetId\)\s*&& isOwner\(userId\)\s*&& \(resource == null \|\| existing\(\)\.ownerId == request\.auth\.uid\);/
    );
    expect(rulesSource).toMatch(
      /match \/goals\/\{goalId\}[\s\S]*allow get: if isValidId\(userId\)\s*&& isValidId\(goalId\)\s*&& isOwner\(userId\)\s*&& \(resource == null \|\| existing\(\)\.ownerId == request\.auth\.uid\);/
    );
  });

  it('enforces RBAC on Phase 6 group budgets (owner-managed) and group goals (owner/member writable, viewer read-only)', () => {
    expect(rulesSource).toContain('function isValidGroupBudget(data, groupId)');
    expect(rulesSource).toContain('function isValidGroupGoal(data, groupId)');
    expect(rulesSource).toMatch(
      /match \/budgets\/\{budgetId\}[\s\S]*allow create: if isValidId\(groupId\)\s*&& isValidId\(budgetId\)\s*&& isSignedIn\(\)\s*&& isValidGroupBudget\(incoming\(\), groupId\)\s*&& isGroupOwner\(groupId\)/
    );
    expect(rulesSource).toMatch(
      /match \/budgets\/\{budgetId\}[\s\S]*allow delete: if isValidId\(groupId\)\s*&& isValidId\(budgetId\)\s*&& isSignedIn\(\)\s*&& isGroupOwner\(groupId\);/
    );
    expect(rulesSource).toMatch(
      /match \/goals\/\{goalId\}[\s\S]*allow create: if isValidId\(groupId\)\s*&& isValidId\(goalId\)\s*&& isSignedIn\(\)\s*&& isValidGroupGoal\(incoming\(\), groupId\)\s*&& canWriteGroupExpense\(groupId\)/
    );
    expect(rulesSource).toMatch(
      /match \/goals\/\{goalId\}[\s\S]*allow delete: if isValidId\(groupId\)\s*&& isValidId\(goalId\)\s*&& isSignedIn\(\)\s*&& canWriteGroupExpense\(groupId\)\s*&& \(existing\(\)\.ownerId == request\.auth\.uid \|\| isGroupOwner\(groupId\)\);/
    );
  });
});

