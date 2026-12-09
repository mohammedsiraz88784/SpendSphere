# SpendSphere Phase 3 — Security Specification & Payload TDD

## 1. Master Source of Truth & Authorization Invariants
1. **Authentication vs Authorization**:
   - Authentication proves *who* a caller is (`request.auth.uid` via Firebase Auth Email/Password or Google Sign-In).
   - Authorization determines *what* that caller may read or write using Firestore Security Rules evaluated against `/groups/{groupId}/members/{uid}`.
2. **Private Expense Isolation**: `/users/{userId}/expenses/{expenseId}` is strictly isolated to `request.auth.uid == userId && existing().ownerId == request.auth.uid`. Even group owners and co-members cannot access another user's private expenses.
3. **Group Membership Isolation**: `/groups/{groupId}` has `allow list: if false`. Reading a group, listing its members, or reading its shared expenses requires `exists(/databases/$(database)/documents/groups/$(groupId)/members/$(request.auth.uid))`.
4. **Role-Based Permissions (RBAC)**:
   - `owner`: Manage group settings, invite users, revoke invites, change non-owner roles (`member` ↔ `viewer`), remove non-owner members, add/edit/delete group expenses.
   - `member`: View group & members, leave group, add/edit/delete **only their own** shared expenses (`ownerId == request.auth.uid`).
   - `viewer`: View group, members, and shared expenses, leave group; **cannot** add, edit, or delete shared expenses.
5. **Anti-Privilege-Escalation**:
   - A user can NEVER change their own role, and NEVER set `role: 'owner'` when joining an existing group or updating a member document.
   - Joining an existing group requires an atomic batch referencing a valid, active, non-expired (`expiresAt > request.time`), under-limit (`usedCount < maxUses`) invitation in `/invitations/{token}` whose `role` matches the new membership's `role`.
6. **Atomic Membership Sync**: Creating/deleting `/users/{uid}/memberships/{groupId}` enforces `existsAfter` / `!existsAfter` against the canonical `/groups/{groupId}/members/{uid}` document.

## 2. The "Dirty Dozen" Phase 3 Attack Payloads (Must Return PERMISSION_DENIED)

| # | Attack Vector | Target Path / Operation | Malicious Payload / Context | Blocking Invariant |
|---|---|---|---|---|
| 1 | **Non-Member Group Read** | `GET /groups/g1` | Authenticated `u2` not in `/groups/g1/members` | `isGroupMember(groupId)` |
| 2 | **Group Enumeration Scraping** | `LIST /groups` | Authenticated `u2` | `allow list: if false` |
| 3 | **Cross-Family Shared Expense Read** | `LIST /groups/g1/expenses` | Authenticated `u2` not in `g1` | `isGroupMember(groupId) && existing().groupId == groupId` |
| 4 | **Other Member Private Expense Read** | `GET /users/u1/expenses/e1` | Authenticated `u2` (even if in same family group!) | `request.auth.uid == userId && existing().ownerId == request.auth.uid` |
| 5 | **Self-Promotion to Owner on Update** | `UPDATE /groups/g1/members/u2` | `{ role: "owner" }` by `u2` | `isGroupOwner(groupId) && memberId != request.auth.uid && incoming().role in ['member', 'viewer']` |
| 6 | **Join Existing Group as Owner** | `CREATE /groups/g1/members/u2` | `{ role: "owner" }` while `/groups/g1` exists | `!exists(/databases/.../groups/$(groupId))` for founder branch; invite branch forbids `'owner'` |
| 7 | **Role Escalation via Invite** | `CREATE /groups/g1/members/u2` | Invite grants `viewer`, payload sets `role: "member"` | `invite.role == incoming().role` |
| 8 | **Expired Invitation Redemption** | `CREATE /groups/g1/members/u2` | Invite with `expiresAt < request.time` | `invite.expiresAt > request.time` |
| 9 | **Revoked / Exhausted Invitation** | `CREATE /groups/g1/members/u2` | Invite with `status: "revoked"` or `usedCount >= maxUses` | `invite.status == 'active' && invite.usedCount < invite.maxUses` |
| 10 | **Viewer Creating/Editing Shared Expense** | `CREATE /groups/g1/expenses/x1` | Authenticated `u3` with `role: "viewer"` | `canWriteGroupExpense(groupId)` (`role in ['owner', 'member']`) |
| 11 | **Member Editing Another Member's Expense** | `UPDATE /groups/g1/expenses/x1` | Authenticated `u2` (`member`), doc has `ownerId: "u1"` | `existing().ownerId == request.auth.uid || isGroupOwner(groupId)` |
| 12 | **Forged Membership Index Without Group Join** | `CREATE /users/u2/memberships/g1` | No matching `/groups/g1/members/u2` in batch | `existsAfter(/databases/.../groups/$(groupId)/members/$(userId))` |
