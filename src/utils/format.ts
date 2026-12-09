import type { NumberingStyle } from '../types/finance';

/**
 * Formats an amount in Indian Rupees using either the Indian numbering system
 * (e.g., ₹1,24,500) or standard international grouping (e.g., ₹124,500).
 */
export function formatINR(
  amount: number,
  numberingStyle: NumberingStyle = 'indian',
  showSign = false
): string {
  const locale = numberingStyle === 'indian' ? 'en-IN' : 'en-US';
  const rounded = Math.round(amount);
  const absFormatted = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.abs(rounded));

  if (rounded < 0) {
    return `-${absFormatted}`;
  }
  if (showSign && rounded > 0) {
    return `+${absFormatted}`;
  }
  return absFormatted;
}

/**
 * Compact Indian Rupee format for chart axes (e.g., ₹45k, ₹1.2L).
 */
export function formatCompactINR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 10000000) {
    return `${sign}₹${(abs / 10000000).toFixed(1)}Cr`;
  }
  if (abs >= 100000) {
    return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  }
  if (abs >= 1000) {
    return `${sign}₹${Math.round(abs / 1000)}k`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

/**
 * Formats an ISO YYYY-MM-DD date string into a concise, readable date like "04 Dec 2026".
 */
export function formatDisplayDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Transparent monthly savings calculation for a category reduction percentage.
 * Formula: currentMonthly * (reductionPercent / 100)
 */
export function calculateCategorySavings(
  currentMonthly: number,
  reductionPercent: number
): {
  monthlySaved: number;
  annualSaved: number;
  newMonthlySpend: number;
} {
  const clampedPercent = Math.max(0, Math.min(100, reductionPercent));
  const monthlySaved = Math.round((currentMonthly * clampedPercent) / 100);
  const annualSaved = monthlySaved * 12;
  const newMonthlySpend = Math.max(0, currentMonthly - monthlySaved);
  return {
    monthlySaved,
    annualSaved,
    newMonthlySpend,
  };
}

/**
 * Deterministic future value of a monthly recurring deposit / SIP.
 * Formula: FV = P * [((1 + r)^n - 1) / r], where r = annualRate / 12, n = years * 12.
 * When annualRatePercent is 0, returns simple cumulative savings: P * n.
 */
export function calculateFutureValue(
  monthlyDeposit: number,
  years: number,
  annualRatePercent: number
): {
  principal: number;
  estimatedInterest: number;
  totalValue: number;
} {
  const months = years * 12;
  const principal = Math.round(monthlyDeposit * months);

  if (monthlyDeposit <= 0 || months <= 0) {
    return { principal: 0, estimatedInterest: 0, totalValue: 0 };
  }

  if (annualRatePercent <= 0) {
    return { principal, estimatedInterest: 0, totalValue: principal };
  }

  const monthlyRate = annualRatePercent / 100 / 12;
  const compoundFactor = (Math.pow(1 + monthlyRate, months) - 1) / monthlyRate;
  const totalValue = Math.round(monthlyDeposit * compoundFactor);
  const estimatedInterest = Math.max(0, totalValue - principal);

  return {
    principal,
    estimatedInterest,
    totalValue,
  };
}

/**
 * Calculates how many months earlier a savings goal can be reached if monthly
 * savings are directed toward it.
 */
export function calculateGoalAcceleration(
  remainingAmount: number,
  currentMonthlyContribution: number,
  additionalMonthlySavings: number
): {
  currentMonths: number;
  acceleratedMonths: number;
  monthsSaved: number;
} {
  if (remainingAmount <= 0 || currentMonthlyContribution <= 0) {
    return { currentMonths: 0, acceleratedMonths: 0, monthsSaved: 0 };
  }
  const currentMonths = Math.ceil(remainingAmount / currentMonthlyContribution);
  if (additionalMonthlySavings <= 0) {
    return { currentMonths, acceleratedMonths: currentMonths, monthsSaved: 0 };
  }
  const acceleratedMonths = Math.ceil(
    remainingAmount / (currentMonthlyContribution + additionalMonthlySavings)
  );
  return {
    currentMonths,
    acceleratedMonths,
    monthsSaved: Math.max(0, currentMonths - acceleratedMonths),
  };
}
