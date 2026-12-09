import type { NumberingStyle } from '../types/finance';

export const MAX_EXPENSE_AMOUNT_MINOR = 1_000_000_000; // ₹1,00,00,000.00 in paise

export type ParseMinorResult =
  | { ok: true; amountMinor: number }
  | { ok: false; error: string };

/**
 * Parses a human-entered INR amount string (e.g., "1250.50", "1,250", "99.5")
 * into exact integer paise WITHOUT using binary floating-point multiplication.
 */
export function parseMajorToMinor(rawInput: string): ParseMinorResult {
  const cleaned = rawInput.replace(/[₹,\s]/g, '').trim();

  if (!cleaned) {
    return { ok: false, error: 'Please enter an expense amount in INR.' };
  }

  if (cleaned.startsWith('-')) {
    return { ok: false, error: 'Expense amount must be greater than ₹0.' };
  }

  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) {
    return {
      ok: false,
      error: 'Enter a valid INR amount with up to 2 decimal places (e.g., 450 or 450.75).',
    };
  }

  const [wholePartStr, fractionPartStr = ''] = cleaned.split('.');
  const wholeRupees = Number.parseInt(wholePartStr, 10);
  const paddedPaise = fractionPartStr.padEnd(2, '0');
  const paise = Number.parseInt(paddedPaise, 10);

  if (!Number.isSafeInteger(wholeRupees) || !Number.isSafeInteger(paise)) {
    return { ok: false, error: 'Entered amount is too large.' };
  }

  const amountMinor = wholeRupees * 100 + paise;

  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, error: 'Expense amount must be greater than ₹0.' };
  }

  if (amountMinor > MAX_EXPENSE_AMOUNT_MINOR) {
    return {
      ok: false,
      error: 'Single expense cannot exceed ₹1,00,00,000.00.',
    };
  }

  return { ok: true, amountMinor };
}

/**
 * Converts exact integer paise into an editable decimal string for form inputs
 * without floating-point rounding drift.
 */
export function formatMinorToMajorInput(amountMinor: number): string {
  const safeMinor = Math.trunc(amountMinor);
  const absMinor = Math.abs(safeMinor);
  const rupees = Math.trunc(absMinor / 100);
  const paise = absMinor % 100;
  const sign = safeMinor < 0 ? '-' : '';
  if (paise === 0) {
    return `${sign}${rupees}`;
  }
  return `${sign}${rupees}.${String(paise).padStart(2, '0')}`;
}

/**
 * Formats exact integer minor currency units (paise) into INR display text.
 * Uses integer quotient & remainder so money is never subjected to float drift.
 */
export function formatMinorINR(
  amountMinor: number,
  numberingStyle: NumberingStyle = 'indian',
  options?: { alwaysShowPaise?: boolean; showSign?: boolean }
): string {
  const safeMinor = Math.trunc(amountMinor);
  const absMinor = Math.abs(safeMinor);
  const wholeRupees = Math.trunc(absMinor / 100);
  const paise = absMinor % 100;

  const locale = numberingStyle === 'indian' ? 'en-IN' : 'en-US';
  const groupedRupees = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format(wholeRupees);

  const showPaise = options?.alwaysShowPaise || paise > 0;
  const paiseSuffix = showPaise ? `.${String(paise).padStart(2, '0')}` : '';

  const prefix =
    safeMinor < 0 ? '-₹' : options?.showSign && safeMinor > 0 ? '+₹' : '₹';

  return `${prefix}${groupedRupees}${paiseSuffix}`;
}

/**
 * Compact axis formatter from integer minor units (e.g., ₹2.5k, ₹1.2L).
 */
export function formatCompactMinorINR(amountMinor: number): string {
  const wholeRupees = Math.trunc(Math.abs(amountMinor) / 100);
  const sign = amountMinor < 0 ? '-' : '';
  if (wholeRupees >= 10000000) {
    return `${sign}₹${(wholeRupees / 10000000).toFixed(1)}Cr`;
  }
  if (wholeRupees >= 100000) {
    return `${sign}₹${(wholeRupees / 100000).toFixed(1)}L`;
  }
  if (wholeRupees >= 1000) {
    return `${sign}₹${(wholeRupees / 1000).toFixed(wholeRupees >= 10000 ? 0 : 1)}k`;
  }
  return `${sign}₹${wholeRupees}`;
}
