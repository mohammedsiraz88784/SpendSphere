const ALLOWED_CATEGORIES = new Set([
  'Groceries & Kirana',
  'Food Delivery',
  'Dining & Cafes',
  'Utilities & Bills',
  'Commute & Fuel',
  'Healthcare',
  'Household & Help',
  'Shopping & Lifestyle',
  'Subscriptions & OTT',
  'Travel & Outings',
]);

const ALLOWED_BUDGET_STATUSES = new Set(['on_track', 'approaching', 'exceeded']);
const ALLOWED_GOAL_STATUSES = new Set([
  'completed',
  'paused',
  'overdue',
  'on_track',
  'behind_pace',
]);
const ALLOWED_INSIGHT_METHODS = new Set([
  'deterministic_metric',
  'statistical_forecast',
  'goal_tracking',
]);
const ALLOWED_SEVERITIES = new Set(['info', 'warning', 'alert', 'positive']);

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function toSafeNonNegInt(value: unknown, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded < 0 || rounded > max) return null;
  return rounded;
}

export interface SanitizedExplainInput {
  scopeLabel: string;
  scopeType: 'personal' | 'group';
  monthLabel: string;
  currencyCode: 'INR';
  currentMonthTotalInr: number;
  previousMonthTotalInr: number;
  monthOverMonthChangePercent: number | null;
  elapsedDays: number;
  daysInMonth: number;
  topCategories: Array<{ category: string; spentInr: number; sharePercent: number }>;
  budgets: Array<{
    label: string;
    limitInr: number;
    actualSpentInr: number;
    percentConsumed: number;
    status: string;
    projectedMonthEndInr: number | null;
    likelyToExceedAtCurrentRate: boolean;
  }>;
  goals: Array<{
    name: string;
    targetInr: number;
    currentInr: number;
    percentComplete: number;
    computedStatus: string;
  }>;
  deterministicInsights: Array<{
    method: string;
    severity: string;
    title: string;
    detail: string;
  }>;
}

/**
 * Strictly whitelists and sanitizes the aggregated explanation payload.
 * Rejects any unexpected raw transaction fields or personal identifiers
 * to enforce privacy data minimization on the server boundary.
 */
export function validateAndSanitizeExplainBody(
  body: unknown
): { ok: true; data: SanitizedExplainInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request payload must be a JSON object.' };
  }

  const raw = body as Record<string, unknown>;

  if (
    'expenses' in raw ||
    'transactions' in raw ||
    'email' in raw ||
    'ownerId' in raw ||
    'merchant' in raw ||
    'description' in raw
  ) {
    return {
      ok: false,
      error: 'Only aggregated totals may be submitted for AI explanations.',
    };
  }

  if (raw.currencyCode !== undefined && raw.currencyCode !== 'INR') {
    return { ok: false, error: 'Only INR currency summaries are supported.' };
  }

  const scopeType =
    raw.scopeType === 'personal' || raw.scopeType === 'group'
      ? raw.scopeType
      : null;
  if (!scopeType) {
    return { ok: false, error: 'Invalid scopeType.' };
  }

  const scopeLabel = clampText(raw.scopeLabel, 60) || 'Personal Workspace';
  const monthLabel = clampText(raw.monthLabel, 24);
  if (!monthLabel) {
    return { ok: false, error: 'Missing monthLabel.' };
  }

  const currentMonthTotalInr = toSafeNonNegInt(raw.currentMonthTotalInr, 100_000_000);
  const previousMonthTotalInr = toSafeNonNegInt(
    raw.previousMonthTotalInr,
    100_000_000
  );
  const elapsedDays = toSafeNonNegInt(raw.elapsedDays, 31);
  const daysInMonth = toSafeNonNegInt(raw.daysInMonth, 31);

  if (
    currentMonthTotalInr === null ||
    previousMonthTotalInr === null ||
    elapsedDays === null ||
    elapsedDays < 1 ||
    daysInMonth === null ||
    daysInMonth < 28 ||
    elapsedDays > daysInMonth
  ) {
    return { ok: false, error: 'Invalid aggregated monthly totals.' };
  }

  let monthOverMonthChangePercent: number | null = null;
  if (
    typeof raw.monthOverMonthChangePercent === 'number' &&
    Number.isFinite(raw.monthOverMonthChangePercent)
  ) {
    monthOverMonthChangePercent = Math.max(
      -1000,
      Math.min(10000, Math.round(raw.monthOverMonthChangePercent))
    );
  }

  const topCategories = Array.isArray(raw.topCategories)
    ? raw.topCategories
        .slice(0, 5)
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null;
          const item = entry as Record<string, unknown>;
          const category = clampText(item.category, 40);
          const spentInr = toSafeNonNegInt(item.spentInr, 100_000_000);
          const sharePercent = toSafeNonNegInt(item.sharePercent, 100);
          if (
            !ALLOWED_CATEGORIES.has(category) ||
            spentInr === null ||
            sharePercent === null
          ) {
            return null;
          }
          return { category, spentInr, sharePercent };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  const budgets = Array.isArray(raw.budgets)
    ? raw.budgets
        .slice(0, 10)
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null;
          const item = entry as Record<string, unknown>;
          const label = clampText(item.label, 50);
          const limitInr = toSafeNonNegInt(item.limitInr, 100_000_000);
          const actualSpentInr = toSafeNonNegInt(item.actualSpentInr, 100_000_000);
          const percentConsumed = toSafeNonNegInt(item.percentConsumed, 10000);
          const status = clampText(item.status, 20);
          const projectedMonthEndInr =
            item.projectedMonthEndInr === null ||
            item.projectedMonthEndInr === undefined
              ? null
              : toSafeNonNegInt(item.projectedMonthEndInr, 100_000_000);
          if (
            !label ||
            limitInr === null ||
            actualSpentInr === null ||
            percentConsumed === null ||
            !ALLOWED_BUDGET_STATUSES.has(status)
          ) {
            return null;
          }
          return {
            label,
            limitInr,
            actualSpentInr,
            percentConsumed,
            status,
            projectedMonthEndInr,
            likelyToExceedAtCurrentRate: Boolean(item.likelyToExceedAtCurrentRate),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  const goals = Array.isArray(raw.goals)
    ? raw.goals
        .slice(0, 8)
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null;
          const item = entry as Record<string, unknown>;
          const name = clampText(item.name, 60);
          const targetInr = toSafeNonNegInt(item.targetInr, 1_000_000_000);
          const currentInr = toSafeNonNegInt(item.currentInr, 1_000_000_000);
          const percentComplete = toSafeNonNegInt(item.percentComplete, 100);
          const computedStatus = clampText(item.computedStatus, 20);
          if (
            !name ||
            targetInr === null ||
            currentInr === null ||
            percentComplete === null ||
            !ALLOWED_GOAL_STATUSES.has(computedStatus)
          ) {
            return null;
          }
          return { name, targetInr, currentInr, percentComplete, computedStatus };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  const deterministicInsights = Array.isArray(raw.deterministicInsights)
    ? raw.deterministicInsights
        .slice(0, 6)
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null;
          const item = entry as Record<string, unknown>;
          const method = clampText(item.method, 30);
          const severity = clampText(item.severity, 20);
          const title = clampText(item.title, 140);
          const detail = clampText(item.detail, 280);
          if (
            !ALLOWED_INSIGHT_METHODS.has(method) ||
            !ALLOWED_SEVERITIES.has(severity) ||
            !title ||
            !detail
          ) {
            return null;
          }
          return { method, severity, title, detail };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  return {
    ok: true,
    data: {
      scopeLabel,
      scopeType,
      monthLabel,
      currencyCode: 'INR',
      currentMonthTotalInr,
      previousMonthTotalInr,
      monthOverMonthChangePercent,
      elapsedDays,
      daysInMonth,
      topCategories,
      budgets,
      goals,
      deterministicInsights,
    },
  };
}
