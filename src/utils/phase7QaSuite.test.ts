import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  ExpenseGroup,
  GroupMemberRecord,
  PersistentBudget,
  PersonalExpense,
  SharedGroupExpense,
} from '../types/finance';
import { validateAndSanitizeExplainBody } from './aiPayloadValidator';
import {
  mapFirebaseAuthError,
  validateLoginInput,
  validatePasswordResetInput,
  validateRegistrationInput,
} from './authValidation';
import {
  evaluateBudgets,
  getActiveMonthContext,
  getMonthPrefixOffset,
  parseInrToMinorWithBounds,
} from './budgetsAndInsights';
import { sanitizeCsvCell } from './csvSafe';
import {
  calculateExpenseMetrics,
  isValidIsoDate,
  validateExpenseDraft,
} from './expenseAnalytics';
import {
  calculateFinancialImpact,
  computeCategoryBaselineFromExpenses,
} from './financialSimulator';
import {
  computeGroupAnalytics,
  resolveGroupDateWindows,
} from './groupAnalytics';
import { parseMajorToMinor } from './money';

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (
      entry.isFile() &&
      /\.(ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith('.test.ts')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Phase 7: End-to-End QA, Data Quality & Security Hardening Suite', () => {
  describe('1. Monetary Precision & Invalid Value Rejection', () => {
    it('rejects negative, zero, non-numeric, scientific notation, 3-decimal, and over-cap monetary strings', () => {
      const invalidInputs = [
        '',
        '   ',
        '0',
        '0.00',
        '-10',
        '-0.01',
        '12.345',
        '1e5',
        'NaN',
        'Infinity',
        '10000000.01', // Exceeds ₹1,00,00,000 cap
        'abc',
        '12..34',
      ];
      for (const raw of invalidInputs) {
        expect(parseMajorToMinor(raw).ok, `Expected "${raw}" to fail`).toBe(false);
      }
    });

    it('converts classic IEEE-754 floating-point trap values into exact integer paise', () => {
      expect(parseMajorToMinor('19.99')).toEqual({ ok: true, amountMinor: 1999 });
      expect(parseMajorToMinor('0.10')).toEqual({ ok: true, amountMinor: 10 });
      expect(parseMajorToMinor('0.20')).toEqual({ ok: true, amountMinor: 20 });
      expect(parseMajorToMinor('₹1,25,000.50')).toEqual({
        ok: true,
        amountMinor: 12_500_050,
      });
      // Goal parser permits ₹0 current savings while rejecting negative values
      expect(
        parseInrToMinorWithBounds('0', {
          allowZero: true,
          maxMinor: 10_000_000_000,
          fieldLabel: 'Current savings',
        })
      ).toEqual({ ok: true, amountMinor: 0 });
      expect(
        parseInrToMinorWithBounds('-1', {
          allowZero: true,
          maxMinor: 10_000_000_000,
          fieldLabel: 'Current savings',
        }).ok
      ).toBe(false);
    });

    it('preserves conservation invariant across odd-paise simulator reductions', () => {
      for (const baseline of [1, 3, 99, 101, 33_333, 999_999]) {
        for (const pct of [1, 7, 15, 20, 33, 50, 99, 100]) {
          const res = calculateFinancialImpact(baseline, pct);
          expect(res.monthlySavingsMinor + res.revisedMonthlyMinor).toBe(baseline);
          expect(res.annualSavingsMinor).toBe(res.monthlySavingsMinor * 12);
        }
      }
    });
  });

  describe('2. Date Boundaries & Calendar Edge Cases', () => {
    it('validates leap years and rejects impossible calendar dates', () => {
      expect(isValidIsoDate('2024-02-29')).toBe(true);
      expect(isValidIsoDate('2025-02-29')).toBe(false);
      expect(isValidIsoDate('2026-04-31')).toBe(false);
      expect(isValidIsoDate('2026-13-01')).toBe(false);
      expect(isValidIsoDate('2026-00-10')).toBe(false);
      expect(isValidIsoDate('1999-12-31')).toBe(false);

      const badDraft = validateExpenseDraft({
        amountMajorInput: '500',
        category: 'Food Delivery',
        description: 'Dinner',
        expenseDate: '2025-02-29',
        paymentMethod: 'UPI',
        merchant: '',
        visibility: 'private',
      });
      expect(badDraft.ok).toBe(false);
    });

    it('handles year-boundary rollovers cleanly across group analytics and budgets', () => {
      const jan1 = new Date(2026, 0, 1); // Jan 1, 2026
      const windows = resolveGroupDateWindows(
        {
          periodPreset: 'current_month',
          customStartDate: '',
          customEndDate: '',
        },
        jan1
      );
      expect(windows.valid).toBe(true);
      expect(windows.current.startDate).toBe('2026-01-01');
      expect(windows.current.endDate).toBe('2026-01-31');
      expect(windows.previous.startDate).toBe('2025-12-01');
      expect(windows.previous.endDate).toBe('2025-12-31');

      const leapFeb = getActiveMonthContext(new Date(2024, 1, 29));
      expect(leapFeb.daysInMonth).toBe(29);
      expect(leapFeb.elapsedDays).toBe(29);
      expect(getMonthPrefixOffset(2026, 0, -1)).toBe('2025-12');
    });

    it('rejects inverted custom date ranges gracefully', () => {
      const invalidRange = resolveGroupDateWindows({
        periodPreset: 'custom',
        customStartDate: '2026-12-20',
        customEndDate: '2026-12-10',
      });
      expect(invalidRange.valid).toBe(false);
      expect(invalidRange.error).toBeTruthy();
    });
  });

  describe('3. Duplicate Records, Missing Data & Currency Isolation Across All Engines', () => {
    const refDate = new Date(2026, 11, 15);

    it('deduplicates IDs and rejects non-INR or corrupted records in personal expense metrics', () => {
      const mixed = [
        {
          id: 'p-1',
          ownerId: 'u1',
          amountMinor: 100_000,
          currencyCode: 'INR',
          category: 'Groceries & Kirana',
          description: 'Milk & fruits',
          expenseDate: '2026-12-05',
          paymentMethod: 'UPI',
          visibility: 'private',
          createdAt: null,
          updatedAt: null,
        },
        // Duplicate ID
        {
          id: 'p-1',
          ownerId: 'u1',
          amountMinor: 100_000,
          currencyCode: 'INR',
          category: 'Groceries & Kirana',
          description: 'Milk & fruits duplicate',
          expenseDate: '2026-12-05',
          paymentMethod: 'UPI',
          visibility: 'private',
          createdAt: null,
          updatedAt: null,
        },
        // Non-INR currency record (corrupted)
        {
          id: 'p-usd',
          ownerId: 'u1',
          amountMinor: 500_000,
          currencyCode: 'USD' as 'INR',
          category: 'Groceries & Kirana',
          description: 'Foreign currency',
          expenseDate: '2026-12-06',
          paymentMethod: 'Credit Card',
          visibility: 'private',
          createdAt: null,
          updatedAt: null,
        },
        // Malformed date
        {
          id: 'p-baddate',
          ownerId: 'u1',
          amountMinor: 300_000,
          currencyCode: 'INR',
          category: 'Food Delivery',
          description: 'Invalid date',
          expenseDate: '2026-02-31',
          paymentMethod: 'UPI',
          visibility: 'private',
          createdAt: null,
          updatedAt: null,
        },
      ] as PersonalExpense[];

      const metrics = calculateExpenseMetrics(mixed, refDate);
      expect(metrics.totalExpenditureMinor).toBe(100_000);
      expect(metrics.monthlyExpenditureMinor).toBe(100_000);
      expect(metrics.averageExpenseMinor).toBe(100_000);
      expect(metrics.activeMonthCount).toBe(1);
    });

    it('excludes non-INR records across group analytics, budgets, and simulator baselines', () => {
      const group: Pick<ExpenseGroup, 'id' | 'name' | 'monthlyPoolTargetMinor'> = {
        id: 'g1',
        name: 'Family',
        monthlyPoolTargetMinor: 1_000_000,
      };
      const members: GroupMemberRecord[] = [
        {
          userId: 'u1',
          groupId: 'g1',
          displayName: 'Aarav',
          role: 'owner',
          invitedBy: 'u1',
          joinedAt: null,
          updatedAt: null,
        },
      ];
      const expenses = [
        {
          id: 'ge-valid',
          ownerId: 'u1',
          ownerName: 'Aarav',
          groupId: 'g1',
          amountMinor: 250_000,
          currencyCode: 'INR',
          category: 'Food Delivery',
          description: 'Family dinner',
          expenseDate: '2026-12-10',
          paymentMethod: 'UPI',
          visibility: 'group_shared',
          createdAt: null,
          updatedAt: null,
        },
        {
          id: 'ge-usd',
          ownerId: 'u1',
          ownerName: 'Aarav',
          groupId: 'g1',
          amountMinor: 900_000,
          currencyCode: 'USD' as 'INR',
          category: 'Food Delivery',
          description: 'Wrong currency',
          expenseDate: '2026-12-10',
          paymentMethod: 'UPI',
          visibility: 'group_shared',
          createdAt: null,
          updatedAt: null,
        },
      ] as SharedGroupExpense[];

      const analytics = computeGroupAnalytics({
        group,
        members,
        expenses,
        filter: {
          periodPreset: 'current_month',
          customStartDate: '',
          customEndDate: '',
          category: 'all',
          memberId: 'all',
        },
        referenceDate: refDate,
      });
      expect(analytics.totalSharedMinor).toBe(250_000);
      expect(analytics.nonGroupRecordsExcluded).toBe(1);

      const budget: PersistentBudget = {
        id: 'b1',
        scopeType: 'group',
        ownerId: 'u1',
        groupId: 'g1',
        budgetKind: 'category',
        category: 'Food Delivery',
        limitMinor: 500_000,
        currencyCode: 'INR',
        warningThresholdPercent: 80,
        createdAt: null,
        updatedAt: null,
      };
      const evalBudgets = evaluateBudgets({
        budgets: [budget],
        expenses,
        scopeType: 'group',
        groupId: 'g1',
        referenceDate: refDate,
      });
      expect(evalBudgets[0].actualSpentMinor).toBe(250_000);

      const simBaseline = computeCategoryBaselineFromExpenses({
        expenses,
        scopeType: 'group',
        groupId: 'g1',
        category: 'Food Delivery',
        periodPreset: 'current_month',
        referenceDate: refDate,
      });
      expect(simBaseline.periodTotalMinor).toBe(250_000);
    });
  });

  describe('4. Server-Side AI Payload Validator (Privacy & Input Security)', () => {
    const validPayload = {
      scopeLabel: 'Personal Workspace',
      scopeType: 'personal',
      monthLabel: 'Dec 2026',
      currencyCode: 'INR',
      currentMonthTotalInr: 18500,
      previousMonthTotalInr: 15000,
      monthOverMonthChangePercent: 23,
      elapsedDays: 10,
      daysInMonth: 31,
      topCategories: [
        { category: 'Food Delivery', spentInr: 6500, sharePercent: 35 },
      ],
      budgets: [
        {
          label: 'Food Delivery',
          limitInr: 5000,
          actualSpentInr: 6500,
          percentConsumed: 130,
          status: 'exceeded',
          projectedMonthEndInr: 20150,
          likelyToExceedAtCurrentRate: false,
        },
      ],
      goals: [
        {
          name: 'Emergency Reserve',
          targetInr: 200000,
          currentInr: 80000,
          percentComplete: 40,
          computedStatus: 'on_track',
        },
      ],
      deterministicInsights: [
        {
          method: 'deterministic_metric',
          severity: 'alert',
          title: 'Food Delivery exceeded monthly budget',
          detail: 'Actual spend ₹6,500 against ₹5,000 limit.',
        },
      ],
    };

    it('accepts a valid privacy-minimized aggregated INR payload', () => {
      const result = validateAndSanitizeExplainBody(validPayload);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.currentMonthTotalInr).toBe(18500);
        expect(result.data.budgets).toHaveLength(1);
      }
    });

    it('rejects any payload attempting to pass raw transactions, emails, ownerIds, or merchants', () => {
      const blockedFields = [
        { expenses: [{ description: 'secret' }] },
        { transactions: [{ amount: 500 }] },
        { email: 'user@example.com' },
        { ownerId: 'uid-123' },
        { merchant: 'Private Clinic' },
        { description: 'Private note' },
      ];
      for (const extra of blockedFields) {
        const result = validateAndSanitizeExplainBody({ ...validPayload, ...extra });
        expect(result.ok).toBe(false);
      }
    });

    it('rejects impossible date windows, non-INR currencies, and negative totals', () => {
      expect(
        validateAndSanitizeExplainBody({ ...validPayload, currencyCode: 'USD' }).ok
      ).toBe(false);
      expect(
        validateAndSanitizeExplainBody({ ...validPayload, elapsedDays: 32, daysInMonth: 31 })
          .ok
      ).toBe(false);
      expect(
        validateAndSanitizeExplainBody({ ...validPayload, currentMonthTotalInr: -100 })
          .ok
      ).toBe(false);
    });
  });

  describe('5. Frontend Secret Hygiene & Safe Rendering Invariants', () => {
    it('ensures no private API keys, unsafe HTML sinks, or iframe-breaking browser dialogs exist in src/', () => {
      const srcDir = path.resolve(__dirname, '..');
      const files = collectSourceFiles(srcDir);
      expect(files.length).toBeGreaterThan(10);

      const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
        { label: 'GEMINI_API_KEY in client code', regex: /GEMINI_API_KEY/ },
        { label: 'Hardcoded OpenAI/Secret key', regex: /\bsk-[A-Za-z0-9]{20,}/ },
        { label: 'dangerouslySetInnerHTML', regex: /dangerouslySetInnerHTML/ },
        { label: 'innerHTML assignment', regex: /\.innerHTML\s*=/ },
        { label: 'eval/new Function', regex: /\b(eval\s*\(|new Function\s*\()/ },
        { label: 'window.alert/confirm/open', regex: /window\.(alert|confirm|open)\s*\(/ },
      ];

      for (const file of files) {
        const content = fs.readFileSync(file, 'utf8');
        for (const pattern of forbiddenPatterns) {
          expect(
            pattern.regex.test(content),
            `Security violation (${pattern.label}) detected in ${path.relative(srcDir, file)}`
          ).toBe(false);
        }
      }
    });
  });

  describe('6. Authentication Validation & Safe Error Mapping', () => {
    it('validates registration, login, and password reset inputs accurately', () => {
      expect(validateRegistrationInput('', 'aarav@example.com', 'secret12').ok).toBe(
        false
      );
      expect(validateRegistrationInput('Aarav', 'invalid-email', 'secret12').ok).toBe(
        false
      );
      expect(validateRegistrationInput('Aarav', 'aarav@example.com', '12345').ok).toBe(
        false
      );
      expect(
        validateRegistrationInput('  Aarav Deshmukh  ', ' aarav@example.com ', 'secret12')
      ).toEqual({
        ok: true,
        displayName: 'Aarav Deshmukh',
        email: 'aarav@example.com',
      });

      expect(validateLoginInput('bad-email', 'secret12').ok).toBe(false);
      expect(validateLoginInput('aarav@example.com', '').ok).toBe(false);
      expect(validateLoginInput('aarav@example.com', 'secret12')).toEqual({
        ok: true,
        email: 'aarav@example.com',
      });

      expect(validatePasswordResetInput('missing-at-sign').ok).toBe(false);
      expect(validatePasswordResetInput('aarav@example.com')).toEqual({
        ok: true,
        email: 'aarav@example.com',
      });
    });

    it('maps Firebase auth error codes without leaking internal project IDs or raw errors', () => {
      const opNotAllowed = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' });
      expect(opNotAllowed).toContain('Email/Password sign-in');
      expect(opNotAllowed).not.toMatch(/firebaseapp\.com|ai-studio-spendsphere/i);

      expect(mapFirebaseAuthError({ code: 'auth/invalid-credential' })).toContain(
        'Invalid email or password'
      );
      expect(mapFirebaseAuthError({ code: 'auth/too-many-requests' })).toContain(
        'Too many failed attempts'
      );
      expect(
        mapFirebaseAuthError(new Error('Internal stack trace with secret-token'))
      ).toBe('Authentication failed. Please check your details and try again.');
    });
  });

  describe('7. CSV Export Formula-Injection Sanitization', () => {
    it('neutralizes spreadsheet formula triggers and quotes special characters safely', () => {
      expect(sanitizeCsvCell('=SUM(A1:A10)')).toBe(`"'=SUM(A1:A10)"`);
      expect(sanitizeCsvCell('+cmd|/C calc!A0')).toBe(`"'+cmd|/C calc!A0"`);
      expect(sanitizeCsvCell('-1+1')).toBe(`"'-1+1"`);
      expect(sanitizeCsvCell('@SUM(1+1)')).toBe(`"'@SUM(1+1)"`);
      expect(sanitizeCsvCell('  =HYPERLINK("http://evil")')).toBe(
        `"'  =HYPERLINK(""http://evil"")"`
      );
      expect(sanitizeCsvCell('Swiggy "Dinner", Koramangala')).toBe(
        `"Swiggy ""Dinner"", Koramangala"`
      );
      expect(sanitizeCsvCell('2026-12-09')).toBe(`"2026-12-09"`);
      expect(sanitizeCsvCell(125000)).toBe(`"125000"`);
    });
  });
});
