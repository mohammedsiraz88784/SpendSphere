import type {
  BudgetKind,
  ExpenseCategory,
  GoalStoredStatus,
  GroupKind,
  PaymentMethod,
  PersonalExpense,
  PersistentBudget,
  PersistentGoal,
  SharedGroupExpense,
  SimulationPeriodPreset,
  SimulationScenario,
} from '../types/finance';
import {
  calculateFinancialImpact,
  computeCategoryBaselineFromExpenses,
} from '../utils/financialSimulator';
import { DEMO_ACCOUNT_ROLES, DEMO_GROUP_ID } from '../utils/demoIdentity';

export interface DemoPersonalExpenseSeed {
  id: string;
  amountMinor: number; // Exact integer paise (INR)
  category: ExpenseCategory;
  description: string;
  expenseDate: string; // ISO YYYY-MM-DD
  paymentMethod: PaymentMethod;
  merchant?: string;
  visibility: 'private' | 'household_ready';
}

export interface DemoGroupExpenseSeed {
  id: string;
  actor: 'owner' | 'member';
  amountMinor: number; // Exact integer paise (INR)
  category: ExpenseCategory;
  description: string;
  expenseDate: string; // ISO YYYY-MM-DD
  paymentMethod: PaymentMethod;
  merchant?: string;
}

export interface DemoBudgetSeed {
  id: string;
  scopeType: 'personal' | 'group';
  budgetKind: BudgetKind;
  category: '' | ExpenseCategory;
  limitMinor: number; // Exact integer paise (INR)
  warningThresholdPercent: number;
  notes?: string;
}

export interface DemoGoalSeed {
  id: string;
  scopeType: 'personal' | 'group';
  actor: 'owner' | 'member';
  name: string;
  targetMinor: number; // Exact integer paise (INR)
  currentMinor: number; // Exact integer paise (INR)
  monthlyContributionMinor: number; // Exact integer paise (INR)
  targetDate: string; // ISO YYYY-MM-DD
  status: GoalStoredStatus;
  notes?: string;
}

export interface DemoSimulationSeed {
  id: string;
  name: string;
  scopeType: 'personal' | 'group';
  groupId: string;
  groupName: string;
  category: ExpenseCategory;
  periodPreset: SimulationPeriodPreset;
  baselineSource: 'actual_history';
  baselineMonthlyMinor: number;
  reductionPercent: number;
  monthlySavingsMinor: number;
  annualSavingsMinor: number;
  revisedMonthlyMinor: number;
  currencyCode: 'INR';
  goalId: string;
  goalTitle: string;
  goalTargetMinor: number;
  goalCurrentMinor: number;
  goalMonthlyContributionMinor: number;
  notes?: string;
}

export interface DemoGroupSeed {
  id: string;
  name: string;
  kind: GroupKind;
  description: string;
  monthlyPoolTargetMinor: number;
}

export interface DemoShowcaseBundle {
  referenceDateIso: string;
  group: DemoGroupSeed;
  personalExpenses: DemoPersonalExpenseSeed[];
  groupExpenses: DemoGroupExpenseSeed[];
  personalBudgets: DemoBudgetSeed[];
  groupBudgets: DemoBudgetSeed[];
  personalGoals: DemoGoalSeed[];
  groupGoals: DemoGoalSeed[];
  simulations: DemoSimulationSeed[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateYmd(year: number, monthIndex: number, day: number): string {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const clampedDay = Math.min(daysInMonth, Math.max(1, Math.trunc(day)));
  return `${year}-${pad2(monthIndex + 1)}-${pad2(clampedDay)}`;
}

/**
 * Generates an ISO date in `referenceDate`'s month offset (0 = current month, -1 = previous, etc.).
 * For the current month (offset === 0), dates are proportionally scaled into `1..referenceDate.getDate()`
 * so seeded showcase expenses are never dated in the future.
 */
function resolveOffsetDate(
  referenceDate: Date,
  monthOffset: number,
  nominalDay: number
): string {
  const target = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth() + monthOffset,
    1
  );
  const year = target.getFullYear();
  const monthIndex = target.getMonth();

  if (monthOffset === 0) {
    const maxDay = Math.max(1, referenceDate.getDate());
    const scaled =
      maxDay === 1
        ? 1
        : Math.max(1, Math.min(maxDay, Math.round(((nominalDay - 1) / 27) * (maxDay - 1)) + 1));
    return formatDateYmd(year, monthIndex, scaled);
  }

  return formatDateYmd(year, monthIndex, nominalDay);
}

/**
 * Builds the complete, deterministic, internally consistent fictional Indian household
 * showcase dataset anchored to `referenceDate` (default: today).
 *
 * Every amount is in exact integer INR paise (1 INR = 100 paise), every category
 * matches the canonical `firestore.rules` allowlist, and every simulator scenario
 * is derived directly from the seeded expenses via SpendSphere's deterministic engine.
 */
export function buildDemoShowcaseDataset(
  referenceDate: Date = new Date()
): DemoShowcaseBundle {
  const d0 = (day: number) => resolveOffsetDate(referenceDate, 0, day);
  const dPrev1 = (day: number) => resolveOffsetDate(referenceDate, -1, day);
  const dPrev2 = (day: number) => resolveOffsetDate(referenceDate, -2, day);
  const dFuture = (monthsAhead: number, day = 15) =>
    resolveOffsetDate(referenceDate, monthsAhead, day);

  const group: DemoGroupSeed = {
    id: DEMO_GROUP_ID,
    name: 'Sharma Family (Demo)',
    kind: 'Family Household',
    description:
      'Fictional Bengaluru household showcasing shared INR expenses, role-based access (Owner, Member, Viewer), budgets, goals, and leaderboard analytics.',
    monthlyPoolTargetMinor: 6_500_000, // ₹65,000
  };

  // ------------------------------------------------------------------
  // 1. Owner's Private Personal Expenses (Current Month: ₹23,000, Prev: ₹18,000, 2M Ago: ₹16,790)
  // ------------------------------------------------------------------
  const personalExpenses: DemoPersonalExpenseSeed[] = [
    // Current month (12 entries = ₹23,000.00)
    {
      id: 'demo_pexp_c01',
      amountMinor: 185_000, // ₹1,850
      category: 'Food Delivery',
      description: 'Weekday lunch bowls & South Indian meals',
      expenseDate: d0(4),
      paymentMethod: 'UPI',
      merchant: 'Swiggy',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c02',
      amountMinor: 142_000, // ₹1,420
      category: 'Food Delivery',
      description: 'Late-evening biryani & dessert order',
      expenseDate: d0(13),
      paymentMethod: 'UPI',
      merchant: 'Zomato',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c03',
      amountMinor: 218_000, // ₹2,180
      category: 'Food Delivery',
      description: 'Weekend sprint dinner & snacks delivery',
      expenseDate: d0(24),
      paymentMethod: 'Credit Card',
      merchant: 'Swiggy & EatClub',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c04',
      amountMinor: 360_000, // ₹3,600
      category: 'Commute & Fuel',
      description: 'Petrol tank full & FASTag highway recharge',
      expenseDate: d0(3),
      paymentMethod: 'Credit Card',
      merchant: 'IndianOil Fuel Station',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c05',
      amountMinor: 155_000, // ₹1,550
      category: 'Commute & Fuel',
      description: 'Office commute cabs & Namma Metro smartcard',
      expenseDate: d0(18),
      paymentMethod: 'UPI',
      merchant: 'Uber & Namma Metro',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c06',
      amountMinor: 128_000, // ₹1,280
      category: 'Dining & Cafes',
      description: 'Specialty filter coffee & client snacks',
      expenseDate: d0(8),
      paymentMethod: 'UPI',
      merchant: 'Third Wave Coffee',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c07',
      amountMinor: 165_000, // ₹1,650
      category: 'Dining & Cafes',
      description: 'Friday evening dinner with colleagues',
      expenseDate: d0(21),
      paymentMethod: 'Credit Card',
      merchant: 'Toit Indiranagar',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c08',
      amountMinor: 240_000, // ₹2,400
      category: 'Shopping & Lifestyle',
      description: 'Online engineering course & technical books',
      expenseDate: d0(6),
      paymentMethod: 'Debit Card',
      merchant: 'Coursera & Bookswagon',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c09',
      amountMinor: 325_000, // ₹3,250
      category: 'Shopping & Lifestyle',
      description: 'Running shoes & fitness accessories',
      expenseDate: d0(16),
      paymentMethod: 'Credit Card',
      merchant: 'Decathlon Bengaluru',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c10',
      amountMinor: 169_000, // ₹1,690
      category: 'Subscriptions & OTT',
      description: 'OTT streaming, music & cloud storage bundle',
      expenseDate: d0(2),
      paymentMethod: 'Auto-Debit',
      merchant: 'Netflix, Spotify & Google One',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_c11',
      amountMinor: 145_000, // ₹1,450
      category: 'Healthcare',
      description: 'Dental consultation & personal supplements',
      expenseDate: d0(11),
      paymentMethod: 'UPI',
      merchant: 'Clove Dental',
      visibility: 'household_ready',
    },
    {
      id: 'demo_pexp_c12',
      amountMinor: 68_000, // ₹680
      category: 'Groceries & Kirana',
      description: 'Desk fruits, dry snacks & roasted makhana',
      expenseDate: d0(26),
      paymentMethod: 'Cash',
      merchant: 'Local Fruit Mandi',
      visibility: 'private',
    },

    // Previous month (7 entries = ₹18,000.00)
    {
      id: 'demo_pexp_m1_01',
      amountMinor: 190_000, // ₹1,900
      category: 'Food Delivery',
      description: 'Weekday Swiggy lunch orders',
      expenseDate: dPrev1(9),
      paymentMethod: 'UPI',
      merchant: 'Swiggy',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m1_02',
      amountMinor: 170_000, // ₹1,700
      category: 'Food Delivery',
      description: 'Weekend Zomato dinner delivery',
      expenseDate: dPrev1(22),
      paymentMethod: 'UPI',
      merchant: 'Zomato',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m1_03',
      amountMinor: 320_000, // ₹3,200
      category: 'Commute & Fuel',
      description: 'Petrol refill for daily commute',
      expenseDate: dPrev1(6),
      paymentMethod: 'Credit Card',
      merchant: 'HPCL Fuel Station',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m1_04',
      amountMinor: 160_000, // ₹1,600
      category: 'Commute & Fuel',
      description: 'Airport cab & metro top-up',
      expenseDate: dPrev1(19),
      paymentMethod: 'UPI',
      merchant: 'BluSmart & Metro',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m1_05',
      amountMinor: 265_000, // ₹2,650
      category: 'Dining & Cafes',
      description: 'Coffee catch-ups & team lunch',
      expenseDate: dPrev1(14),
      paymentMethod: 'UPI',
      merchant: 'Blue Tokai & Burma Burma',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m1_06',
      amountMinor: 410_000, // ₹4,100
      category: 'Shopping & Lifestyle',
      description: 'Workwear shirts & home desk lamp',
      expenseDate: dPrev1(17),
      paymentMethod: 'Credit Card',
      merchant: 'Fabindia & IKEA',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m1_07',
      amountMinor: 169_000, // ₹1,690
      category: 'Subscriptions & OTT',
      description: 'OTT streaming, music & cloud storage bundle',
      expenseDate: dPrev1(2),
      paymentMethod: 'Auto-Debit',
      merchant: 'Netflix, Spotify & Google One',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m1_08',
      amountMinor: 116_000, // ₹1,160
      category: 'Healthcare',
      description: 'Annual preventive blood panel',
      expenseDate: dPrev1(24),
      paymentMethod: 'UPI',
      merchant: 'Tata 1mg Labs',
      visibility: 'private',
    },

    // Two months ago (5 entries = ₹16,790.00)
    {
      id: 'demo_pexp_m2_01',
      amountMinor: 385_000, // ₹3,850
      category: 'Food Delivery',
      description: 'Monthly weekday food delivery total',
      expenseDate: dPrev2(12),
      paymentMethod: 'UPI',
      merchant: 'Swiggy & Zomato',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m2_02',
      amountMinor: 495_000, // ₹4,950
      category: 'Commute & Fuel',
      description: 'Petrol & metro recharge',
      expenseDate: dPrev2(8),
      paymentMethod: 'Credit Card',
      merchant: 'IndianOil & Namma Metro',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m2_03',
      amountMinor: 240_000, // ₹2,400
      category: 'Dining & Cafes',
      description: 'Weekend brunch & cafe visits',
      expenseDate: dPrev2(18),
      paymentMethod: 'UPI',
      merchant: 'Araku Coffee',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m2_04',
      amountMinor: 390_000, // ₹3,900
      category: 'Shopping & Lifestyle',
      description: 'Festive apparel & personal books',
      expenseDate: dPrev2(21),
      paymentMethod: 'Credit Card',
      merchant: 'Myntra & Crossword',
      visibility: 'private',
    },
    {
      id: 'demo_pexp_m2_05',
      amountMinor: 169_000, // ₹1,690
      category: 'Subscriptions & OTT',
      description: 'OTT streaming, music & cloud storage bundle',
      expenseDate: dPrev2(2),
      paymentMethod: 'Auto-Debit',
      merchant: 'Netflix, Spotify & Google One',
      visibility: 'private',
    },
  ];

  // ------------------------------------------------------------------
  // 2. Shared Group Expenses (Multi-member: Owner Aarav + Member Priya)
  // Current Month: ₹67,500 (Aarav ₹35,300 / Priya ₹32,200)
  // Previous Month: ₹56,000 (Aarav ₹28,850 / Priya ₹27,150)
  // Two Months Ago: ₹52,050 (Aarav ₹25,900 / Priya ₹26,150)
  // ------------------------------------------------------------------
  const groupExpenses: DemoGroupExpenseSeed[] = [
    // Current month — Owner (Aarav: ₹35,300)
    {
      id: 'demo_gexp_c01',
      actor: 'owner',
      amountMinor: 2_200_000, // ₹22,000
      category: 'Household & Help',
      description: 'Monthly apartment rent & RWA society maintenance',
      expenseDate: d0(2),
      paymentMethod: 'NetBanking',
      merchant: 'MyGate RWA & Landlord Transfer',
    },
    {
      id: 'demo_gexp_c02',
      actor: 'owner',
      amountMinor: 465_000, // ₹4,650
      category: 'Utilities & Bills',
      description: 'Electricity & piped cooking gas monthly bill',
      expenseDate: d0(9),
      paymentMethod: 'Auto-Debit',
      merchant: 'BESCOM & GAIL Gas',
    },
    {
      id: 'demo_gexp_c03',
      actor: 'owner',
      amountMinor: 345_000, // ₹3,450
      category: 'Dining & Cafes',
      description: 'Sunday family lunch & festive filter coffee outing',
      expenseDate: d0(17),
      paymentMethod: 'UPI',
      merchant: 'MTR 1924 Indiranagar',
    },
    {
      id: 'demo_gexp_c04',
      actor: 'owner',
      amountMinor: 520_000, // ₹5,200
      category: 'Travel & Outings',
      description: 'Family movie night & Coorg homestay advance',
      expenseDate: d0(23),
      paymentMethod: 'Credit Card',
      merchant: 'PVR & Coorg Coffee Stay',
    },

    // Current month — Member (Priya: ₹32,200)
    {
      id: 'demo_gexp_c05',
      actor: 'member',
      amountMinor: 980_000, // ₹9,800
      category: 'Groceries & Kirana',
      description: 'Monthly staples: atta, dal, cold-pressed oil & rice',
      expenseDate: d0(4),
      paymentMethod: 'UPI',
      merchant: 'BigBasket & Sri Lakshmi Kirana',
    },
    {
      id: 'demo_gexp_c06',
      actor: 'member',
      amountMinor: 495_000, // ₹4,950
      category: 'Groceries & Kirana',
      description: 'Fresh organic vegetables, A2 milk & dairy top-ups',
      expenseDate: d0(15),
      paymentMethod: 'UPI',
      merchant: 'Country Delight & Zepto',
    },
    {
      id: 'demo_gexp_c07',
      actor: 'member',
      amountMinor: 850_000, // ₹8,500
      category: 'Household & Help',
      description: 'Cook & housekeeping staff monthly salary',
      expenseDate: d0(5),
      paymentMethod: 'UPI',
      merchant: 'Household Staff Transfer',
    },
    {
      id: 'demo_gexp_c08',
      actor: 'member',
      amountMinor: 245_000, // ₹2,450
      category: 'Utilities & Bills',
      description: 'Fiber broadband & Airtel family postpaid plan',
      expenseDate: d0(7),
      paymentMethod: 'Auto-Debit',
      merchant: 'ACT Fibernet & Airtel',
    },
    {
      id: 'demo_gexp_c09',
      actor: 'member',
      amountMinor: 360_000, // ₹3,600
      category: 'Healthcare',
      description: 'Parents routine prescription refill & diagnostics',
      expenseDate: d0(19),
      paymentMethod: 'Debit Card',
      merchant: 'Apollo Pharmacy',
    },
    {
      id: 'demo_gexp_c10',
      actor: 'member',
      amountMinor: 290_000, // ₹2,900
      category: 'Shopping & Lifestyle',
      description: 'School tuition books & weekend learning workshop',
      expenseDate: d0(22),
      paymentMethod: 'UPI',
      merchant: 'Sapna Book House & STEM Club',
    },

    // Previous month — Owner (Aarav: ₹28,850)
    {
      id: 'demo_gexp_m1_01',
      actor: 'owner',
      amountMinor: 2_200_000, // ₹22,000
      category: 'Household & Help',
      description: 'Monthly apartment rent & RWA society maintenance',
      expenseDate: dPrev1(2),
      paymentMethod: 'NetBanking',
      merchant: 'MyGate RWA & Landlord Transfer',
    },
    {
      id: 'demo_gexp_m1_02',
      actor: 'owner',
      amountMinor: 415_000, // ₹4,150
      category: 'Utilities & Bills',
      description: 'Electricity & piped gas bill',
      expenseDate: dPrev1(10),
      paymentMethod: 'Auto-Debit',
      merchant: 'BESCOM & GAIL Gas',
    },
    {
      id: 'demo_gexp_m1_03',
      actor: 'owner',
      amountMinor: 270_000, // ₹2,700
      category: 'Dining & Cafes',
      description: 'Family anniversary dinner outing',
      expenseDate: dPrev1(20),
      paymentMethod: 'UPI',
      merchant: 'Vidyarthi Bhavan & Corner House',
    },

    // Previous month — Member (Priya: ₹27,150)
    {
      id: 'demo_gexp_m1_04',
      actor: 'member',
      amountMinor: 890_000, // ₹8,900
      category: 'Groceries & Kirana',
      description: 'Monthly pantry staples & spices',
      expenseDate: dPrev1(5),
      paymentMethod: 'UPI',
      merchant: 'BigBasket & Local Kirana',
    },
    {
      id: 'demo_gexp_m1_05',
      actor: 'member',
      amountMinor: 450_000, // ₹4,500
      category: 'Groceries & Kirana',
      description: 'Weekly dairy, fruits & fresh greens',
      expenseDate: dPrev1(18),
      paymentMethod: 'UPI',
      merchant: 'Country Delight',
    },
    {
      id: 'demo_gexp_m1_06',
      actor: 'member',
      amountMinor: 850_000, // ₹8,500
      category: 'Household & Help',
      description: 'Cook & housekeeping staff monthly salary',
      expenseDate: dPrev1(4),
      paymentMethod: 'UPI',
      merchant: 'Household Staff Transfer',
    },
    {
      id: 'demo_gexp_m1_07',
      actor: 'member',
      amountMinor: 245_000, // ₹2,450
      category: 'Utilities & Bills',
      description: 'Fiber broadband & Airtel family postpaid plan',
      expenseDate: dPrev1(7),
      paymentMethod: 'Auto-Debit',
      merchant: 'ACT Fibernet & Airtel',
    },
    {
      id: 'demo_gexp_m1_08',
      actor: 'member',
      amountMinor: 280_000, // ₹2,800
      category: 'Healthcare',
      description: 'Parents monthly pharmacy refill',
      expenseDate: dPrev1(16),
      paymentMethod: 'Debit Card',
      merchant: 'Apollo Pharmacy',
    },

    // Two months ago — Owner (Aarav: ₹25,900) & Member (Priya: ₹26,150)
    {
      id: 'demo_gexp_m2_01',
      actor: 'owner',
      amountMinor: 2_200_000, // ₹22,000
      category: 'Household & Help',
      description: 'Monthly apartment rent & RWA society maintenance',
      expenseDate: dPrev2(2),
      paymentMethod: 'NetBanking',
      merchant: 'MyGate RWA & Landlord Transfer',
    },
    {
      id: 'demo_gexp_m2_02',
      actor: 'owner',
      amountMinor: 390_000, // ₹3,900
      category: 'Utilities & Bills',
      description: 'Electricity & piped gas bill',
      expenseDate: dPrev2(11),
      paymentMethod: 'Auto-Debit',
      merchant: 'BESCOM & GAIL Gas',
    },
    {
      id: 'demo_gexp_m2_03',
      actor: 'member',
      amountMinor: 1_310_000, // ₹13,100
      category: 'Groceries & Kirana',
      description: 'Monthly kirana provisions, fruits & dairy',
      expenseDate: dPrev2(6),
      paymentMethod: 'UPI',
      merchant: 'BigBasket & Country Delight',
    },
    {
      id: 'demo_gexp_m2_04',
      actor: 'member',
      amountMinor: 850_000, // ₹8,500
      category: 'Household & Help',
      description: 'Cook & housekeeping staff monthly salary',
      expenseDate: dPrev2(4),
      paymentMethod: 'UPI',
      merchant: 'Household Staff Transfer',
    },
    {
      id: 'demo_gexp_m2_05',
      actor: 'member',
      amountMinor: 245_000, // ₹2,450
      category: 'Utilities & Bills',
      description: 'Fiber broadband & family postpaid plan',
      expenseDate: dPrev2(7),
      paymentMethod: 'Auto-Debit',
      merchant: 'ACT Fibernet & Airtel',
    },
    {
      id: 'demo_gexp_m2_06',
      actor: 'member',
      amountMinor: 210_000, // ₹2,100
      category: 'Healthcare',
      description: 'Routine clinic visit & medicines',
      expenseDate: dPrev2(19),
      paymentMethod: 'UPI',
      merchant: 'Manipal Clinic & Pharmacy',
    },
  ];

  // ------------------------------------------------------------------
  // 3. Budgets — Mix of Exceeded, Approaching Limit, and On-Track
  // ------------------------------------------------------------------
  const personalBudgets: DemoBudgetSeed[] = [
    {
      id: 'demo_pbgt_overall',
      scopeType: 'personal',
      budgetKind: 'overall',
      category: '',
      limitMinor: 2_800_000, // ₹28,000 (Actual ₹23,000 = 82% -> approaching at 80% threshold)
      warningThresholdPercent: 80,
      notes: 'Demo personal monthly ceiling across all private categories',
    },
    {
      id: 'demo_pbgt_food_delivery',
      scopeType: 'personal',
      budgetKind: 'category',
      category: 'Food Delivery',
      limitMinor: 450_000, // ₹4,500 (Actual ₹5,450 = 121% -> exceeded)
      warningThresholdPercent: 80,
      notes: 'Keep weekday Swiggy/Zomato orders under ₹4,500',
    },
    {
      id: 'demo_pbgt_commute',
      scopeType: 'personal',
      budgetKind: 'category',
      category: 'Commute & Fuel',
      limitMinor: 600_000, // ₹6,000 (Actual ₹5,150 = 86% -> approaching)
      warningThresholdPercent: 80,
      notes: 'Fuel, FASTag, Metro & office cabs',
    },
    {
      id: 'demo_pbgt_dining',
      scopeType: 'personal',
      budgetKind: 'category',
      category: 'Dining & Cafes',
      limitMinor: 450_000, // ₹4,500 (Actual ₹2,930 = 65% -> on_track)
      warningThresholdPercent: 80,
      notes: 'Coffee runs and casual outings',
    },
    {
      id: 'demo_pbgt_subscriptions',
      scopeType: 'personal',
      budgetKind: 'category',
      category: 'Subscriptions & OTT',
      limitMinor: 250_000, // ₹2,500 (Actual ₹1,690 = 68% -> on_track)
      warningThresholdPercent: 80,
      notes: 'Streaming & cloud plans',
    },
  ];

  const groupBudgets: DemoBudgetSeed[] = [
    {
      id: 'demo_gbgt_overall',
      scopeType: 'group',
      budgetKind: 'overall',
      category: '',
      limitMinor: 6_500_000, // ₹65,000 (Actual ₹67,500 = 104% -> exceeded)
      warningThresholdPercent: 85,
      notes: 'Monthly Sharma Family (Demo) shared pool target',
    },
    {
      id: 'demo_gbgt_groceries',
      scopeType: 'group',
      budgetKind: 'category',
      category: 'Groceries & Kirana',
      limitMinor: 1_600_000, // ₹16,000 (Actual ₹14,750 = 92% -> approaching)
      warningThresholdPercent: 80,
      notes: 'Monthly staples, produce, and dairy',
    },
    {
      id: 'demo_gbgt_utilities',
      scopeType: 'group',
      budgetKind: 'category',
      category: 'Utilities & Bills',
      limitMinor: 900_000, // ₹9,000 (Actual ₹7,100 = 79% -> on_track)
      warningThresholdPercent: 80,
      notes: 'Electricity, piped gas, fiber broadband & mobile',
    },
    {
      id: 'demo_gbgt_healthcare',
      scopeType: 'group',
      budgetKind: 'category',
      category: 'Healthcare',
      limitMinor: 600_000, // ₹6,000 (Actual ₹3,600 = 60% -> on_track)
      warningThresholdPercent: 80,
      notes: 'Parents routine pharmacy & preventive check-ups',
    },
    {
      id: 'demo_gbgt_dining',
      scopeType: 'group',
      budgetKind: 'category',
      category: 'Dining & Cafes',
      limitMinor: 300_000, // ₹3,000 (Actual ₹3,450 = 115% -> exceeded)
      warningThresholdPercent: 80,
      notes: 'Weekend family dining outings',
    },
  ];

  // ------------------------------------------------------------------
  // 4. Savings Goals — Mix of On-Track, Behind-Pace, Completed, and Paused
  // ------------------------------------------------------------------
  const personalGoals: DemoGoalSeed[] = [
    {
      id: 'demo_pgoal_emergency',
      scopeType: 'personal',
      actor: 'owner',
      name: 'Personal Liquid Buffer (Demo)',
      targetMinor: 30_000_000, // ₹3,00,000
      currentMinor: 22_500_000, // ₹2,25,000 (75%)
      monthlyContributionMinor: 1_200_000, // ₹12,000/mo -> on track
      targetDate: dFuture(10, 15),
      status: 'active',
      notes: '6-month personal reserve in a liquid fund',
    },
    {
      id: 'demo_pgoal_upskill',
      scopeType: 'personal',
      actor: 'owner',
      name: 'Workstation & Certification Fund (Demo)',
      targetMinor: 12_000_000, // ₹1,20,000
      currentMinor: 3_600_000, // ₹36,000 (30%)
      monthlyContributionMinor: 500_000, // ₹5,000/mo vs ~₹10,500 needed -> behind pace
      targetDate: dFuture(8, 20),
      status: 'active',
      notes: 'New laptop and cloud architecture certification',
    },
    {
      id: 'demo_pgoal_fitness',
      scopeType: 'personal',
      actor: 'owner',
      name: 'Home Fitness Gear Fund (Demo)',
      targetMinor: 4_500_000, // ₹45,000
      currentMinor: 4_500_000, // ₹45,000 (100%)
      monthlyContributionMinor: 0,
      targetDate: dFuture(2, 10),
      status: 'completed',
      notes: 'Completed goal showcasing 100% progress state',
    },
  ];

  const groupGoals: DemoGoalSeed[] = [
    {
      id: 'demo_ggoal_emergency',
      scopeType: 'group',
      actor: 'owner',
      name: 'Sharma Family Emergency Corpus (Demo)',
      targetMinor: 60_000_000, // ₹6,00,000
      currentMinor: 45_000_000, // ₹4,50,000 (75%)
      monthlyContributionMinor: 1_800_000, // ₹18,000/mo -> on track
      targetDate: dFuture(12, 15),
      status: 'active',
      notes: 'Joint family reserve for medical and household contingencies',
    },
    {
      id: 'demo_ggoal_himachal',
      scopeType: 'group',
      actor: 'member',
      name: 'Annual Himachal Family Holiday (Demo)',
      targetMinor: 15_000_000, // ₹1,50,000
      currentMinor: 4_500_000, // ₹45,000 (30%)
      monthlyContributionMinor: 600_000, // ₹6,000/mo -> behind pace
      targetDate: dFuture(9, 25),
      status: 'active',
      notes: 'Autumn family trip covering flights, stays, and local travel',
    },
    {
      id: 'demo_ggoal_solar',
      scopeType: 'group',
      actor: 'owner',
      name: 'Home Solar Inverter Upgrade (Demo)',
      targetMinor: 9_500_000, // ₹95,000
      currentMinor: 2_850_000, // ₹28,500 (30%)
      monthlyContributionMinor: 400_000, // ₹4,000/mo
      targetDate: dFuture(18, 10),
      status: 'paused',
      notes: 'Paused until emergency corpus reaches 85%',
    },
  ];

  // ------------------------------------------------------------------
  // 5. Saved Simulator Scenarios — Derived Deterministically From Seeded Expenses
  // ------------------------------------------------------------------
  const personalRecordsForSim: PersonalExpense[] = personalExpenses.map((e) => ({
    ...e,
    ownerId: 'demo-owner-preview',
    currencyCode: 'INR',
    createdAt: null,
    updatedAt: null,
  }));

  const groupRecordsForSim: SharedGroupExpense[] = groupExpenses.map((e) => ({
    id: e.id,
    ownerId: e.actor === 'owner' ? 'demo-owner-preview' : 'demo-member-preview',
    ownerName:
      e.actor === 'owner'
        ? DEMO_ACCOUNT_ROLES.owner.displayName
        : DEMO_ACCOUNT_ROLES.member.displayName,
    groupId: group.id,
    amountMinor: e.amountMinor,
    currencyCode: 'INR',
    category: e.category,
    description: e.description,
    expenseDate: e.expenseDate,
    paymentMethod: e.paymentMethod,
    merchant: e.merchant,
    visibility: 'group_shared',
    createdAt: null,
    updatedAt: null,
  }));

  const foodBaseline = computeCategoryBaselineFromExpenses({
    expenses: personalRecordsForSim,
    scopeType: 'personal',
    category: 'Food Delivery',
    periodPreset: 'current_month',
    referenceDate,
  });
  const foodImpact = calculateFinancialImpact(foodBaseline.effectiveBaselineMinor, 25);

  const groceriesBaseline = computeCategoryBaselineFromExpenses({
    expenses: groupRecordsForSim,
    scopeType: 'group',
    groupId: group.id,
    category: 'Groceries & Kirana',
    periodPreset: 'last_3_months',
    referenceDate,
  });
  const groceriesImpact = calculateFinancialImpact(
    groceriesBaseline.effectiveBaselineMinor,
    15
  );

  const diningBaseline = computeCategoryBaselineFromExpenses({
    expenses: groupRecordsForSim,
    scopeType: 'group',
    groupId: group.id,
    category: 'Dining & Cafes',
    periodPreset: 'current_month',
    referenceDate,
  });
  const diningImpact = calculateFinancialImpact(
    diningBaseline.effectiveBaselineMinor,
    20
  );

  const simulations: DemoSimulationSeed[] = [
    {
      id: 'demo_sim_food_delivery',
      name: 'Trim Personal Food Delivery -25% (Demo)',
      scopeType: 'personal',
      groupId: '',
      groupName: '',
      category: 'Food Delivery',
      periodPreset: 'current_month',
      baselineSource: 'actual_history',
      baselineMonthlyMinor: foodImpact.baselineMonthlyMinor,
      reductionPercent: foodImpact.reductionPercent,
      monthlySavingsMinor: foodImpact.monthlySavingsMinor,
      annualSavingsMinor: foodImpact.annualSavingsMinor,
      revisedMonthlyMinor: foodImpact.revisedMonthlyMinor,
      currencyCode: 'INR',
      goalId: personalGoals[0].id,
      goalTitle: personalGoals[0].name,
      goalTargetMinor: personalGoals[0].targetMinor,
      goalCurrentMinor: personalGoals[0].currentMinor,
      goalMonthlyContributionMinor: personalGoals[0].monthlyContributionMinor,
      notes: 'Hypothetical: cook 2 extra weekday meals at home instead of ordering in.',
    },
    {
      id: 'demo_sim_family_groceries',
      name: 'Batch-Buy Family Groceries -15% (Demo)',
      scopeType: 'group',
      groupId: group.id,
      groupName: group.name,
      category: 'Groceries & Kirana',
      periodPreset: 'last_3_months',
      baselineSource: 'actual_history',
      baselineMonthlyMinor: groceriesImpact.baselineMonthlyMinor,
      reductionPercent: groceriesImpact.reductionPercent,
      monthlySavingsMinor: groceriesImpact.monthlySavingsMinor,
      annualSavingsMinor: groceriesImpact.annualSavingsMinor,
      revisedMonthlyMinor: groceriesImpact.revisedMonthlyMinor,
      currencyCode: 'INR',
      goalId: groupGoals[0].id,
      goalTitle: groupGoals[0].name,
      goalTargetMinor: groupGoals[0].targetMinor,
      goalCurrentMinor: groupGoals[0].currentMinor,
      goalMonthlyContributionMinor: groupGoals[0].monthlyContributionMinor,
      notes: 'Hypothetical: plan weekly staple purchases to cut quick-commerce delivery markups.',
    },
    {
      id: 'demo_sim_family_dining',
      name: 'Family Dining & Cafes -20% (Demo)',
      scopeType: 'group',
      groupId: group.id,
      groupName: group.name,
      category: 'Dining & Cafes',
      periodPreset: 'current_month',
      baselineSource: 'actual_history',
      baselineMonthlyMinor: diningImpact.baselineMonthlyMinor,
      reductionPercent: diningImpact.reductionPercent,
      monthlySavingsMinor: diningImpact.monthlySavingsMinor,
      annualSavingsMinor: diningImpact.annualSavingsMinor,
      revisedMonthlyMinor: diningImpact.revisedMonthlyMinor,
      currencyCode: 'INR',
      goalId: groupGoals[1].id,
      goalTitle: groupGoals[1].name,
      goalTargetMinor: groupGoals[1].targetMinor,
      goalCurrentMinor: groupGoals[1].currentMinor,
      goalMonthlyContributionMinor: groupGoals[1].monthlyContributionMinor,
      notes: 'Hypothetical: redirect 20% of dining spend toward the Himachal holiday fund.',
    },
  ];

  return {
    referenceDateIso: formatDateYmd(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    ),
    group,
    personalExpenses,
    groupExpenses,
    personalBudgets,
    groupBudgets,
    personalGoals,
    groupGoals,
    simulations,
  };
}

/**
 * Helper used by automated verification tests to materialize typed SpendSphere records
 * directly from a `DemoShowcaseBundle` without touching Firestore.
 */
export function materializeDemoRecordsForVerification(
  bundle: DemoShowcaseBundle,
  uids: { ownerUid: string; memberUid: string; viewerUid: string }
): {
  personalExpenses: PersonalExpense[];
  groupExpenses: SharedGroupExpense[];
  personalBudgets: PersistentBudget[];
  groupBudgets: PersistentBudget[];
  personalGoals: PersistentGoal[];
  groupGoals: PersistentGoal[];
  simulations: SimulationScenario[];
} {
  return {
    personalExpenses: bundle.personalExpenses.map((e) => ({
      ...e,
      ownerId: uids.ownerUid,
      currencyCode: 'INR',
      createdAt: null,
      updatedAt: null,
    })),
    groupExpenses: bundle.groupExpenses.map((e) => ({
      id: e.id,
      ownerId: e.actor === 'owner' ? uids.ownerUid : uids.memberUid,
      ownerName:
        e.actor === 'owner'
          ? DEMO_ACCOUNT_ROLES.owner.displayName
          : DEMO_ACCOUNT_ROLES.member.displayName,
      groupId: bundle.group.id,
      amountMinor: e.amountMinor,
      currencyCode: 'INR',
      category: e.category,
      description: e.description,
      expenseDate: e.expenseDate,
      paymentMethod: e.paymentMethod,
      merchant: e.merchant,
      visibility: 'group_shared',
      createdAt: null,
      updatedAt: null,
    })),
    personalBudgets: bundle.personalBudgets.map((b) => ({
      id: b.id,
      scopeType: 'personal',
      ownerId: uids.ownerUid,
      groupId: '',
      budgetKind: b.budgetKind,
      category: b.category,
      limitMinor: b.limitMinor,
      currencyCode: 'INR',
      warningThresholdPercent: b.warningThresholdPercent,
      notes: b.notes,
      createdAt: null,
      updatedAt: null,
    })),
    groupBudgets: bundle.groupBudgets.map((b) => ({
      id: b.id,
      scopeType: 'group',
      ownerId: uids.ownerUid,
      groupId: bundle.group.id,
      budgetKind: b.budgetKind,
      category: b.category,
      limitMinor: b.limitMinor,
      currencyCode: 'INR',
      warningThresholdPercent: b.warningThresholdPercent,
      notes: b.notes,
      createdAt: null,
      updatedAt: null,
    })),
    personalGoals: bundle.personalGoals.map((g) => ({
      id: g.id,
      scopeType: 'personal',
      ownerId: uids.ownerUid,
      ownerName: DEMO_ACCOUNT_ROLES.owner.displayName,
      groupId: '',
      name: g.name,
      targetMinor: g.targetMinor,
      currentMinor: g.currentMinor,
      monthlyContributionMinor: g.monthlyContributionMinor,
      targetDate: g.targetDate,
      status: g.status,
      currencyCode: 'INR',
      notes: g.notes,
      createdAt: null,
      updatedAt: null,
    })),
    groupGoals: bundle.groupGoals.map((g) => ({
      id: g.id,
      scopeType: 'group',
      ownerId: g.actor === 'owner' ? uids.ownerUid : uids.memberUid,
      ownerName:
        g.actor === 'owner'
          ? DEMO_ACCOUNT_ROLES.owner.displayName
          : DEMO_ACCOUNT_ROLES.member.displayName,
      groupId: bundle.group.id,
      name: g.name,
      targetMinor: g.targetMinor,
      currentMinor: g.currentMinor,
      monthlyContributionMinor: g.monthlyContributionMinor,
      targetDate: g.targetDate,
      status: g.status,
      currencyCode: 'INR',
      notes: g.notes,
      createdAt: null,
      updatedAt: null,
    })),
    simulations: bundle.simulations.map((s) => ({
      ...s,
      ownerId: uids.ownerUid,
      createdAt: null,
      updatedAt: null,
    })),
  };
}
