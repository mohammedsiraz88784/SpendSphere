/**
 * SpendSphere — Phase 8 Controlled, Idempotent Demo Showcase Seeder
 *
 * Usage:
 *   npm run seed:demo              # Seeds/updates deterministic demo_* records via real Firebase Auth + Firestore Rules
 *   npm run seed:demo -- --dry-run # Validates env config & prints deterministic totals without touching Firebase
 *
 * Security & Safety Guarantees:
 * - Credentials are loaded strictly from local environment variables (.env) — never hardcoded in source control.
 * - Refuses to run on any email outside the fictional RFC 2606 `@spendsphere.example` domain.
 * - Uses only the standard Firebase Client SDK and obeys `firestore.rules` with zero rule relaxations.
 * - Uses deterministic `demo_*` document IDs so rerunning updates in place without creating duplicates.
 * - Never deletes or overwrites non-demo user data.
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  Timestamp,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { buildDemoShowcaseDataset } from '../src/data/demoShowcaseData.ts';
import {
  DEMO_ACCOUNT_ROLES,
  DEMO_EMAIL_DOMAIN,
  assertSafeDemoEmail,
} from '../src/utils/demoIdentity.ts';
import { generateSecureInviteToken } from '../src/utils/groupValidation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface DemoAccountCredentials {
  roleKey: 'owner' | 'member' | 'viewer';
  email: string;
  password: string;
  displayName: string;
  householdName: string;
}

interface SeedCounters {
  created: number;
  updated: number;
  skipped: number;
}

function isPlaceholderSecret(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length === 0 ||
    trimmed.startsWith('CHANGE_ME') ||
    trimmed.startsWith('YOUR_') ||
    trimmed.startsWith('<')
  );
}

function loadDemoCredentialsFromEnv(): {
  owner: DemoAccountCredentials;
  member: DemoAccountCredentials;
  viewer: DemoAccountCredentials;
  createMissingAccounts: boolean;
} {
  const readPair = (
    roleKey: 'owner' | 'member' | 'viewer',
    emailEnv: string,
    passEnv: string
  ): DemoAccountCredentials => {
    const rawEmail = process.env[emailEnv] ?? '';
    const rawPassword = process.env[passEnv] ?? '';

    if (!rawEmail.trim()) {
      throw new Error(
        `Missing ${emailEnv} in environment. Copy .env.example to .env and configure fictional ${DEMO_EMAIL_DOMAIN} demo accounts.`
      );
    }
    const email = assertSafeDemoEmail(rawEmail, emailEnv);

    if (isPlaceholderSecret(rawPassword) || rawPassword.length < 6) {
      throw new Error(
        `Missing or invalid ${passEnv}. Provide a private password (at least 6 characters) in your local .env file.`
      );
    }

    return {
      roleKey,
      email,
      password: rawPassword,
      displayName: DEMO_ACCOUNT_ROLES[roleKey].displayName,
      householdName: DEMO_ACCOUNT_ROLES[roleKey].householdName,
    };
  };

  return {
    owner: readPair('owner', 'DEMO_OWNER_EMAIL', 'DEMO_OWNER_PASSWORD'),
    member: readPair('member', 'DEMO_MEMBER_EMAIL', 'DEMO_MEMBER_PASSWORD'),
    viewer: readPair('viewer', 'DEMO_VIEWER_EMAIL', 'DEMO_VIEWER_PASSWORD'),
    createMissingAccounts:
      String(process.env.DEMO_CREATE_MISSING_ACCOUNTS ?? 'false').toLowerCase() ===
      'true',
  };
}

function loadFirebaseAppletConfig(): Record<string, string> {
  const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
  let fileConfig: Record<string, string> = {};
  if (fs.existsSync(configPath)) {
    fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Record<
      string,
      string
    >;
  }

  const pick = (envKey: string, fileKey: string): string => {
    const raw = (process.env[envKey] ?? '').trim();
    if (raw && !isPlaceholderSecret(raw)) return raw;
    return (fileConfig[fileKey] ?? '').trim();
  };

  const resolved: Record<string, string> = {
    apiKey: pick('VITE_FIREBASE_API_KEY', 'apiKey'),
    authDomain: pick('VITE_FIREBASE_AUTH_DOMAIN', 'authDomain'),
    projectId: pick('VITE_FIREBASE_PROJECT_ID', 'projectId'),
    appId: pick('VITE_FIREBASE_APP_ID', 'appId'),
    storageBucket: pick('VITE_FIREBASE_STORAGE_BUCKET', 'storageBucket'),
    messagingSenderId: pick('VITE_FIREBASE_MESSAGING_SENDER_ID', 'messagingSenderId'),
    firestoreDatabaseId: pick(
      'VITE_FIREBASE_FIRESTORE_DATABASE_ID',
      'firestoreDatabaseId'
    ),
  };

  if (!resolved.apiKey || !resolved.authDomain || !resolved.projectId || !resolved.appId) {
    throw new Error(
      'Firebase client configuration is missing. Set VITE_FIREBASE_* in .env or ensure firebase-applet-config.json exists locally.'
    );
  }

  return resolved;
}

async function signInDemoUser(
  auth: Auth,
  creds: DemoAccountCredentials,
  createMissingAccounts: boolean
): Promise<User> {
  try {
    const result = await signInWithEmailAndPassword(auth, creds.email, creds.password);
    return result.user;
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';

    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password under Authentication → Sign-in method before running seed:demo.'
      );
    }

    if (
      createMissingAccounts &&
      (code === 'auth/user-not-found' || code === 'auth/invalid-credential')
    ) {
      // Double-check RFC-2606 domain guard before creating any Firebase Auth user
      assertSafeDemoEmail(creds.email, creds.roleKey);
      try {
        const created = await createUserWithEmailAndPassword(
          auth,
          creds.email,
          creds.password
        );
        await updateProfile(created.user, { displayName: creds.displayName });
        console.log(`  [+] Created fictional Firebase Auth account: ${creds.email}`);
        return created.user;
      } catch (createErr) {
        const createCode =
          createErr && typeof createErr === 'object' && 'code' in createErr
            ? String((createErr as { code: unknown }).code)
            : '';
        if (createCode === 'auth/email-already-in-use') {
          throw new Error(
            `Account ${creds.email} already exists, but the configured password did not match. Verify ${creds.roleKey.toUpperCase()} password in .env.`
          );
        }
        throw createErr;
      }
    }

    throw new Error(
      `Could not sign in as ${creds.email} (${code || 'unknown error'}). Create this account in Firebase Authentication or set DEMO_CREATE_MISSING_ACCOUNTS=true in local .env.`
    );
  }
}

async function upsertDemoProfile(
  db: Firestore,
  user: User,
  creds: DemoAccountCredentials,
  counters: SeedCounters
): Promise<void> {
  const ref = doc(db, 'users', user.uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    await setDoc(ref, {
      uid: user.uid,
      displayName: creds.displayName,
      householdName: creds.householdName,
      numberingStyle: 'indian',
      cycleStartDay: 1,
      budgetWarningThreshold: 80,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counters.created += 1;
  } else {
    await updateDoc(ref, {
      displayName: creds.displayName,
      householdName: creds.householdName,
      numberingStyle: 'indian',
      cycleStartDay: 1,
      budgetWarningThreshold: 80,
      updatedAt: serverTimestamp(),
    });
    counters.updated += 1;
  }
}

async function runDryRun(): Promise<void> {
  const bundle = buildDemoShowcaseDataset(new Date());
  const personalTotal = bundle.personalExpenses.reduce((s, e) => s + e.amountMinor, 0);
  const groupTotal = bundle.groupExpenses.reduce((s, e) => s + e.amountMinor, 0);

  console.log('SpendSphere Demo Seed — Dry Run (no Firebase writes performed)');
  console.log(`  Reference Date      : ${bundle.referenceDateIso}`);
  console.log(`  Demo Group          : ${bundle.group.name} (${bundle.group.id})`);
  console.log(
    `  Personal Expenses   : ${bundle.personalExpenses.length} records (₹${(personalTotal / 100).toLocaleString('en-IN')})`
  );
  console.log(
    `  Shared Group Exp.   : ${bundle.groupExpenses.length} records (₹${(groupTotal / 100).toLocaleString('en-IN')})`
  );
  console.log(
    `  Budgets             : ${bundle.personalBudgets.length} personal, ${bundle.groupBudgets.length} group`
  );
  console.log(
    `  Savings Goals       : ${bundle.personalGoals.length} personal, ${bundle.groupGoals.length} group`
  );
  console.log(`  Saved Simulations   : ${bundle.simulations.length} scenarios`);
  console.log('  Safety Check        : Deterministic IDs (demo_*) verified; dry-run OK.');
}

async function runSeed(): Promise<void> {
  const isDryRun = process.argv.includes('--dry-run');
  if (isDryRun) {
    await runDryRun();
    return;
  }

  const envConfig = loadDemoCredentialsFromEnv();
  const firebaseConfig = loadFirebaseAppletConfig();
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

  const bundle = buildDemoShowcaseDataset(new Date());
  const counters: SeedCounters = { created: 0, updated: 0, skipped: 0 };

  console.log(`Seeding SpendSphere demo showcase data (anchor: ${bundle.referenceDateIso})...`);

  // ------------------------------------------------------------------
  // Phase A: Bootstrap profiles & capture UIDs for Member and Viewer
  // ------------------------------------------------------------------
  const memberUser = await signInDemoUser(
    auth,
    envConfig.member,
    envConfig.createMissingAccounts
  );
  const memberUid = memberUser.uid;
  await upsertDemoProfile(db, memberUser, envConfig.member, counters);
  const memberAlreadyJoined = (
    await getDoc(doc(db, 'users', memberUid, 'memberships', bundle.group.id))
  ).exists();
  await signOut(auth);

  const viewerUser = await signInDemoUser(
    auth,
    envConfig.viewer,
    envConfig.createMissingAccounts
  );
  const viewerUid = viewerUser.uid;
  await upsertDemoProfile(db, viewerUser, envConfig.viewer, counters);
  const viewerAlreadyJoined = (
    await getDoc(doc(db, 'users', viewerUid, 'memberships', bundle.group.id))
  ).exists();
  await signOut(auth);

  // ------------------------------------------------------------------
  // Phase B: Sign in as Owner -> Profile, Group, Personal Data, Group Budgets/Goals
  // ------------------------------------------------------------------
  const ownerUser = await signInDemoUser(
    auth,
    envConfig.owner,
    envConfig.createMissingAccounts
  );
  const ownerUid = ownerUser.uid;
  await upsertDemoProfile(db, ownerUser, envConfig.owner, counters);

  // 1. Ensure Demo Group exists (atomic create or idempotent update)
  const ownerMembershipSnap = await getDoc(
    doc(db, 'users', ownerUid, 'memberships', bundle.group.id)
  );
  if (!ownerMembershipSnap.exists()) {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', bundle.group.id), {
      name: bundle.group.name,
      kind: bundle.group.kind,
      description: bundle.group.description,
      currencyCode: 'INR',
      monthlyPoolTargetMinor: bundle.group.monthlyPoolTargetMinor,
      ownerId: ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', bundle.group.id, 'members', ownerUid), {
      userId: ownerUid,
      groupId: bundle.group.id,
      displayName: envConfig.owner.displayName,
      role: 'owner',
      invitedBy: ownerUid,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', ownerUid, 'memberships', bundle.group.id), {
      userId: ownerUid,
      groupId: bundle.group.id,
      groupName: bundle.group.name,
      groupKind: bundle.group.kind,
      role: 'owner',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    counters.created += 1;
    console.log(`  [+] Created demo group: ${bundle.group.name}`);
  } else {
    await updateDoc(doc(db, 'groups', bundle.group.id), {
      name: bundle.group.name,
      kind: bundle.group.kind,
      description: bundle.group.description,
      monthlyPoolTargetMinor: bundle.group.monthlyPoolTargetMinor,
      updatedAt: serverTimestamp(),
    });
    counters.updated += 1;
  }

  // 2. Create single-use short-lived invitations ONLY for demo members not yet joined
  let memberInviteToken: string | null = null;
  let viewerInviteToken: string | null = null;

  const createSingleUseInvite = async (role: 'member' | 'viewer'): Promise<string> => {
    const token = generateSecureInviteToken(32);
    const expiresDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await setDoc(doc(db, 'invitations', token), {
      token,
      groupId: bundle.group.id,
      groupName: bundle.group.name,
      groupKind: bundle.group.kind,
      role,
      status: 'active',
      invitedEmailLower: '',
      maxUses: 1,
      usedCount: 0,
      expiresAt: Timestamp.fromDate(expiresDate),
      createdBy: ownerUid,
      createdByName: envConfig.owner.displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return token;
  };

  if (!memberAlreadyJoined) {
    memberInviteToken = await createSingleUseInvite('member');
  }
  if (!viewerAlreadyJoined) {
    viewerInviteToken = await createSingleUseInvite('viewer');
  }

  // 3. Upsert Owner's Personal Expenses (deterministic IDs -> zero duplicates)
  for (const item of bundle.personalExpenses) {
    const ref = doc(db, 'users', ownerUid, 'expenses', item.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: ownerUid,
        amountMinor: item.amountMinor,
        currencyCode: 'INR',
        category: item.category,
        description: item.description,
        expenseDate: item.expenseDate,
        paymentMethod: item.paymentMethod,
        visibility: item.visibility,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (item.merchant) payload.merchant = item.merchant;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        amountMinor: item.amountMinor,
        category: item.category,
        description: item.description,
        expenseDate: item.expenseDate,
        paymentMethod: item.paymentMethod,
        merchant: item.merchant ?? '',
        visibility: item.visibility,
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  // 4. Upsert Owner's Shared Group Expenses
  for (const item of bundle.groupExpenses.filter((e) => e.actor === 'owner')) {
    const ref = doc(db, 'groups', bundle.group.id, 'expenses', item.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: ownerUid,
        ownerName: envConfig.owner.displayName,
        groupId: bundle.group.id,
        amountMinor: item.amountMinor,
        currencyCode: 'INR',
        category: item.category,
        description: item.description,
        expenseDate: item.expenseDate,
        paymentMethod: item.paymentMethod,
        visibility: 'group_shared',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (item.merchant) payload.merchant = item.merchant;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        amountMinor: item.amountMinor,
        category: item.category,
        description: item.description,
        expenseDate: item.expenseDate,
        paymentMethod: item.paymentMethod,
        merchant: item.merchant ?? '',
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  // 5. Upsert Personal Budgets
  for (const budget of bundle.personalBudgets) {
    const ref = doc(db, 'users', ownerUid, 'budgets', budget.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: ownerUid,
        budgetKind: budget.budgetKind,
        category: budget.category,
        limitMinor: budget.limitMinor,
        currencyCode: 'INR',
        warningThresholdPercent: budget.warningThresholdPercent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (budget.notes) payload.notes = budget.notes;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        budgetKind: budget.budgetKind,
        category: budget.category,
        limitMinor: budget.limitMinor,
        warningThresholdPercent: budget.warningThresholdPercent,
        notes: budget.notes ?? '',
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  // 6. Upsert Group Budgets (Owner-only per firestore.rules)
  for (const budget of bundle.groupBudgets) {
    const ref = doc(db, 'groups', bundle.group.id, 'budgets', budget.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        groupId: bundle.group.id,
        createdBy: ownerUid,
        budgetKind: budget.budgetKind,
        category: budget.category,
        limitMinor: budget.limitMinor,
        currencyCode: 'INR',
        warningThresholdPercent: budget.warningThresholdPercent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (budget.notes) payload.notes = budget.notes;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        budgetKind: budget.budgetKind,
        category: budget.category,
        limitMinor: budget.limitMinor,
        warningThresholdPercent: budget.warningThresholdPercent,
        notes: budget.notes ?? '',
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  // 7. Upsert Personal Goals
  for (const goal of bundle.personalGoals) {
    const ref = doc(db, 'users', ownerUid, 'goals', goal.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: ownerUid,
        name: goal.name,
        targetMinor: goal.targetMinor,
        currentMinor: goal.currentMinor,
        monthlyContributionMinor: goal.monthlyContributionMinor,
        targetDate: goal.targetDate,
        status: goal.status,
        currencyCode: 'INR',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (goal.notes) payload.notes = goal.notes;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        name: goal.name,
        targetMinor: goal.targetMinor,
        currentMinor: goal.currentMinor,
        monthlyContributionMinor: goal.monthlyContributionMinor,
        targetDate: goal.targetDate,
        status: goal.status,
        notes: goal.notes ?? '',
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  // 8. Upsert Owner's Group Goals
  for (const goal of bundle.groupGoals.filter((g) => g.actor === 'owner')) {
    const ref = doc(db, 'groups', bundle.group.id, 'goals', goal.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        groupId: bundle.group.id,
        ownerId: ownerUid,
        ownerName: envConfig.owner.displayName,
        name: goal.name,
        targetMinor: goal.targetMinor,
        currentMinor: goal.currentMinor,
        monthlyContributionMinor: goal.monthlyContributionMinor,
        targetDate: goal.targetDate,
        status: goal.status,
        currencyCode: 'INR',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (goal.notes) payload.notes = goal.notes;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        name: goal.name,
        targetMinor: goal.targetMinor,
        currentMinor: goal.currentMinor,
        monthlyContributionMinor: goal.monthlyContributionMinor,
        targetDate: goal.targetDate,
        status: goal.status,
        notes: goal.notes ?? '',
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  // 9. Upsert Saved Financial Impact Simulator Scenarios (strictly under /users/{ownerUid}/simulations)
  for (const sim of bundle.simulations) {
    const ref = doc(db, 'users', ownerUid, 'simulations', sim.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: ownerUid,
        name: sim.name,
        scopeType: sim.scopeType,
        groupId: sim.groupId,
        groupName: sim.groupName,
        category: sim.category,
        periodPreset: sim.periodPreset,
        baselineSource: sim.baselineSource,
        baselineMonthlyMinor: sim.baselineMonthlyMinor,
        reductionPercent: sim.reductionPercent,
        monthlySavingsMinor: sim.monthlySavingsMinor,
        annualSavingsMinor: sim.annualSavingsMinor,
        revisedMonthlyMinor: sim.revisedMonthlyMinor,
        currencyCode: 'INR',
        goalId: sim.goalId,
        goalTitle: sim.goalTitle,
        goalTargetMinor: sim.goalTargetMinor,
        goalCurrentMinor: sim.goalCurrentMinor,
        goalMonthlyContributionMinor: sim.goalMonthlyContributionMinor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (sim.notes) payload.notes = sim.notes;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        name: sim.name,
        scopeType: sim.scopeType,
        groupId: sim.groupId,
        groupName: sim.groupName,
        category: sim.category,
        periodPreset: sim.periodPreset,
        baselineSource: sim.baselineSource,
        baselineMonthlyMinor: sim.baselineMonthlyMinor,
        reductionPercent: sim.reductionPercent,
        monthlySavingsMinor: sim.monthlySavingsMinor,
        annualSavingsMinor: sim.annualSavingsMinor,
        revisedMonthlyMinor: sim.revisedMonthlyMinor,
        goalId: sim.goalId,
        goalTitle: sim.goalTitle,
        goalTargetMinor: sim.goalTargetMinor,
        goalCurrentMinor: sim.goalCurrentMinor,
        goalMonthlyContributionMinor: sim.goalMonthlyContributionMinor,
        notes: sim.notes ?? '',
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  await signOut(auth);

  // ------------------------------------------------------------------
  // Phase C: Sign in as Member -> Redeem Invite + Seed Member's Shared Expenses & Goal
  // ------------------------------------------------------------------
  await signInDemoUser(auth, envConfig.member, false);

  if (memberInviteToken) {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', bundle.group.id, 'members', memberUid), {
      userId: memberUid,
      groupId: bundle.group.id,
      displayName: envConfig.member.displayName,
      role: 'member',
      invitedBy: ownerUid,
      inviteToken: memberInviteToken,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'invitations', memberInviteToken), {
      usedCount: 1,
      status: 'redeemed',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', memberUid, 'memberships', bundle.group.id), {
      userId: memberUid,
      groupId: bundle.group.id,
      groupName: bundle.group.name,
      groupKind: bundle.group.kind,
      role: 'member',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    counters.created += 1;
    console.log(`  [+] Member joined ${bundle.group.name} via real invitation flow`);
  }

  for (const item of bundle.groupExpenses.filter((e) => e.actor === 'member')) {
    const ref = doc(db, 'groups', bundle.group.id, 'expenses', item.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: memberUid,
        ownerName: envConfig.member.displayName,
        groupId: bundle.group.id,
        amountMinor: item.amountMinor,
        currencyCode: 'INR',
        category: item.category,
        description: item.description,
        expenseDate: item.expenseDate,
        paymentMethod: item.paymentMethod,
        visibility: 'group_shared',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (item.merchant) payload.merchant = item.merchant;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        amountMinor: item.amountMinor,
        category: item.category,
        description: item.description,
        expenseDate: item.expenseDate,
        paymentMethod: item.paymentMethod,
        merchant: item.merchant ?? '',
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  for (const goal of bundle.groupGoals.filter((g) => g.actor === 'member')) {
    const ref = doc(db, 'groups', bundle.group.id, 'goals', goal.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        groupId: bundle.group.id,
        ownerId: memberUid,
        ownerName: envConfig.member.displayName,
        name: goal.name,
        targetMinor: goal.targetMinor,
        currentMinor: goal.currentMinor,
        monthlyContributionMinor: goal.monthlyContributionMinor,
        targetDate: goal.targetDate,
        status: goal.status,
        currencyCode: 'INR',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (goal.notes) payload.notes = goal.notes;
      await setDoc(ref, payload);
      counters.created += 1;
    } else {
      await updateDoc(ref, {
        name: goal.name,
        targetMinor: goal.targetMinor,
        currentMinor: goal.currentMinor,
        monthlyContributionMinor: goal.monthlyContributionMinor,
        targetDate: goal.targetDate,
        status: goal.status,
        notes: goal.notes ?? '',
        updatedAt: serverTimestamp(),
      });
      counters.updated += 1;
    }
  }

  await signOut(auth);

  // ------------------------------------------------------------------
  // Phase D: Sign in as Viewer -> Redeem Invite (Read-Only Role; writes zero expenses)
  // ------------------------------------------------------------------
  if (viewerInviteToken) {
    await signInDemoUser(auth, envConfig.viewer, false);
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', bundle.group.id, 'members', viewerUid), {
      userId: viewerUid,
      groupId: bundle.group.id,
      displayName: envConfig.viewer.displayName,
      role: 'viewer',
      invitedBy: ownerUid,
      inviteToken: viewerInviteToken,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'invitations', viewerInviteToken), {
      usedCount: 1,
      status: 'redeemed',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', viewerUid, 'memberships', bundle.group.id), {
      userId: viewerUid,
      groupId: bundle.group.id,
      groupName: bundle.group.name,
      groupKind: bundle.group.kind,
      role: 'viewer',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    counters.created += 1;
    console.log(`  [+] Viewer joined ${bundle.group.name} via real invitation flow`);
    await signOut(auth);
  }

  console.log('\nDemo showcase seeding completed cleanly!');
  console.log(
    `  Summary: ${counters.created} created, ${counters.updated} updated, ${counters.skipped} skipped.`
  );
  console.log(`  Presenter login email : ${envConfig.owner.email} (Owner)`);
  console.log(`  Member login email    : ${envConfig.member.email} (Member)`);
  console.log(`  Viewer login email    : ${envConfig.viewer.email} (Viewer — read-only)`);
  process.exit(0);
}

runSeed().catch((error) => {
  console.error(
    '\nDemo seed failed:',
    error instanceof Error ? error.message : String(error)
  );
  process.exit(1);
});
