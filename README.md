# SpendSphere — Shared Financial Intelligence Platform

SpendSphere is a shared financial intelligence web application designed for Indian families and friends. It combines strict personal expense privacy with collaborative group tracking, deterministic financial analytics, savings goal tracking, and a transparent **Financial Impact Simulator**.

---

## 1. Project Overview

SpendSphere supports six core product capabilities:

1. **Personal Expense Tracking**: Private INR expense ledger stored in exact integer minor units (paise) with full CRUD, multi-criteria filtering (date range, category, payment method, amount range, visibility, search), and live totals/trends.
2. **Family & Friends Groups (RBAC)**: Create Family Household or Friends Circle groups, issue cryptographically random time-expiring invitation links/codes (optionally email-restricted), and enforce `Owner`, `Member`, and `Viewer` permissions.
3. **Family Hub & Expenditure Analytics**: Group dashboard showing shared expenditure, member summaries, highest-spending member/category, category breakdown, 6-month & 14-day trends, group budget utilization, and a transparent spending leaderboard.
4. **Financial Impact Simulator**: Deterministic "what-if" modeling engine using half-up integer paise rounding to evaluate category reductions, monthly/annual/3-year/5-year savings, goal acceleration, saved scenarios, and side-by-side scenario comparisons—completely isolated from real transactions.
5. **Budgets, Savings Goals & Smart Insights**: Personal and group monthly budgets (overall or category-specific), personal and group savings goals with required monthly pace tracking, deterministic alerts, linear run-rate pace forecasts, and trailing 3-month category anomaly detection.
6. **Optional Gemini Explanation Layer**: Authenticated, server-side explanation endpoint (`POST /api/insights/explain`) that translates strictly aggregated INR totals into plain-language summaries without ever seeing raw descriptions, merchants, or private records.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons |
| Backend / API | Express 4 (`server.ts`, running via `tsx` in dev and `node server.ts` in production) |
| Authentication | Firebase Authentication (Email/Password, Password Reset, Email Verification, Google Sign-In) |
| Database | Cloud Firestore (named database configured via `firebase-applet-config.json`) |
| Optional AI Layer | `@google/genai` SDK (`gemini-4-hydrogen`), server-side only |
| Testing & Security | Vitest 5, `@firebase/eslint-plugin-security-rules`, TypeScript `tsc --noEmit` |

---

## 3. Architecture

```text
Browser (React 19 SPA)
 ├── Firebase Auth SDK ───────────────► Firebase Authentication
 ├── Cloud Firestore SDK ─────────────► Cloud Firestore (enforced by firestore.rules)
 │    ├── Private personal data: /users/{uid}/*
 │    ├── Shared group data:     /groups/{groupId}/*
 │    └── Expiring invites:      /invitations/{token}
 └── POST /api/insights/explain ──────► Express Server (server.ts, Port 3000)
      (Bearer Firebase ID Token +        ├── Verifies Firebase ID token (fail-closed)
       aggregated INR summary only)      ├── Applies per-user rate limit & schema sanitizer
                                         └── Calls Gemini API via process.env.GEMINI_API_KEY
```

### Key Architectural Principles
- **Exact Integer Money Representation**: Every monetary amount is stored and calculated in integer paise (`amountMinor`, `limitMinor`, `targetMinor`) with `currencyCode: 'INR'`, preventing IEEE-754 floating-point drift.
- **Deterministic First, AI Optional**: All totals, leaderboards, budgets, pace forecasts, and simulations are computed deterministically from stored records. AI never invents numbers and is invoked only when the user clicks **Explain with Gemini AI**.
- **Defense in Depth**: UI controls mirror group roles for clarity, while `firestore.rules` and server-side token verification enforce every permission authoritatively.

---

## 4. Database Structure (Cloud Firestore)

Full formal schemas are defined in [`firebase-blueprint.json`](./firebase-blueprint.json) and enforced in [`firestore.rules`](./firestore.rules):

| Collection Path | Ownership / Scope | Purpose |
|---|---|---|
| `/users/{userId}` | Strict Owner | Workspace preferences (display name, numbering style, cycle day, warning threshold) |
| `/users/{userId}/expenses/{expenseId}` | Strict Owner | Private personal expenses (never readable by group members) |
| `/users/{userId}/budgets/{budgetId}` | Strict Owner | Personal overall or category monthly budgets |
| `/users/{userId}/goals/{goalId}` | Strict Owner | Personal savings goals |
| `/users/{userId}/simulations/{scenarioId}` | Strict Owner | Saved hypothetical Financial Impact Simulator scenarios |
| `/users/{userId}/memberships/{groupId}` | Owner read / atomic sync | Fast index of groups the user belongs to, bound atomically to `/groups/{groupId}/members/{userId}` |
| `/groups/{groupId}` | Group Members | Group metadata & monthly pool target (global listing disabled) |
| `/groups/{groupId}/members/{memberId}` | Group Members | Authoritative RBAC role records (`owner`, `member`, `viewer`) |
| `/groups/{groupId}/expenses/{expenseId}` | Group Members | Shared expenses explicitly scoped to a single group |
| `/groups/{groupId}/budgets/{budgetId}` | Members read / Owner write | Group overall or category monthly budgets |
| `/groups/{groupId}/goals/{goalId}` | Members read / Owner & Member write | Shared group savings goals |
| `/invitations/{token}` | Creator / Verified recipient | Cryptographically random (32-char, ~192-bit), time-expiring invitation tokens |

---

## 5. Authentication & Permissions

### Authentication Flows
- Email & password registration (with automatic verification email dispatch)
- Email & password login
- Password reset email
- Google Sign-In (`signInWithPopup`)
- Real-time auth session tracking (`onAuthStateChanged`) and clean logout

### Group Role Permission Matrix (Enforced in `firestore.rules`)

| Capability | Owner | Member | Viewer | Non-Member |
|---|:---:|:---:|:---:|:---:|
| Read group details, members, shared expenses, analytics, budgets, goals | Yes | Yes | Yes | No |
| Create / edit / delete own shared group expenses | Yes | Yes | No | No |
| Edit / delete another member's shared expense | Yes | No | No | No |
| Create / edit / delete group monthly budgets | Yes | No | No | No |
| Create / update group savings goals | Yes | Yes | No | No |
| Delete group savings goal | Any | Own only | No | No |
| Update group settings, manage roles (`member` ↔ `viewer`), issue/revoke invites | Yes | No | No | No |
| Promote self or another user to `owner` | No | No | No | No |
| Read another user's private `/users/{uid}/*` records | No | No | No | No |

---

## 6. Setup Instructions

### Prerequisites
- Node.js 22+ (or Bun)
- Firebase project configured in `firebase-applet-config.json` (already provisioned in AI Studio)

### Environment Variables
Copy `.env.example` to `.env` for local runs (in AI Studio, set secrets via the **Secrets** panel — never commit real keys). See [`SECURITY_AND_GITHUB.md`](./SECURITY_AND_GITHUB.md) for the full breakdown of **server-only secrets** vs. **public client configuration**.

```bash
# Server-only secrets (never prefix with VITE_)
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"

# Public Firebase Web SDK client configuration (optional in AI Studio when local firebase-applet-config.json is present)
VITE_FIREBASE_API_KEY=""
VITE_FIREBASE_AUTH_DOMAIN=""
VITE_FIREBASE_PROJECT_ID=""
VITE_FIREBASE_STORAGE_BUCKET=""
VITE_FIREBASE_MESSAGING_SENDER_ID=""
VITE_FIREBASE_APP_ID=""
VITE_FIREBASE_FIRESTORE_DATABASE_ID=""
```

### Install & Run Locally
```bash
npm install
npm run dev
```
The full-stack Express + Vite server listens on `http://localhost:3000`.

> **Note on Email/Password Auth**: Ensure **Email/Password** is enabled in your Firebase Console under **Authentication → Sign-in method** in addition to Google Sign-In. If Firebase configuration is absent in a fresh GitHub clone, SpendSphere surfaces a clear setup message while keeping **Continue with Demo Account** usable.

---

## 7. Testing Instructions

Run the full automated verification suite before every release:

```bash
# 1. Run all Vitest unit, analytics, simulator, data-quality, and rules tests
npx vitest run

# 2. Lint Cloud Firestore security rules for common misconfigurations
npx eslint firestore.rules

# 3. TypeScript static typecheck
npm run lint

# 4. Production frontend bundle check
npm run build
```

Test coverage spans:
- `src/utils/expensePhase2.test.ts` — Personal expense validation, filtering, integer money arithmetic
- `src/utils/groupPhase3.test.ts` — Group validation, expiring invites, RBAC permission helpers
- `src/utils/groupAnalytics.test.ts` — Group analytics, deduplication, leaderboard, period comparisons
- `src/utils/financialSimulator.test.ts` — Half-up rounding, conservation invariants, goal impact, multi-scenario comparisons
- `src/utils/budgetsAndInsights.test.ts` — Personal/group budgets, goals, pace forecasts, anomalies, privacy payload minimization
- `src/utils/phase7QaSuite.test.ts` — Edge-case monetary inputs, leap-year/year-rollover date boundaries, currency isolation, server AI sanitizer, frontend secret hygiene
- `src/utils/demoShowcaseData.test.ts` — Demo domain isolation guard, deterministic IDs, and numerical consistency across personal/group analytics, budgets, goals, and simulator scenarios
- `src/utils/demoSessionLogic.test.ts` — Local in-memory Demo Mode completeness, analytics verification, and zero Firebase/storage access guard
- `src/utils/repoSecurityReadiness.test.ts` — `.gitignore` rules, `.env.example` / `firebase-applet-config.example.json` secret hygiene, env-first Firebase config loader, and tracked-file secret scan
- `firestore.rules.test.ts` — Automated static assertions on `firestore.rules` isolation, RBAC, and validation invariants

---

## 8. Deployment Process (AI Studio & Firebase)

Do **not** enable paid upgrades automatically without reviewing usage and billing caps first.

### Step 1: Verify Code & Rules Locally
Run `npx vitest run`, `npx eslint firestore.rules`, `npm run lint`, and `npm run build` and confirm all checks pass cleanly.

### Step 2: Configure Secrets & Auth Providers
1. In the AI Studio **Secrets** panel, verify `GEMINI_API_KEY` is configured (optional — if omitted, all deterministic analytics, budgets, goals, and simulator features continue working and the AI explanation endpoint returns a clear 503 message).
2. In the **Firebase Console**, verify authorized domains include your deployed Cloud Run / Shared App URL under **Authentication → Settings → Authorized domains**, and confirm **Email/Password** and **Google** providers are enabled.

### Step 3: Deploy Firestore Rules (When Modified)
If `firestore.rules` has been changed, deploy rules explicitly through Firebase CLI (`firebase deploy --only firestore:rules`) or the AI Studio Firebase deployment action.

### Step 4: Deploy Application via AI Studio
1. Use AI Studio's **Deploy / Share** flow to build (`npm run build`) and deploy the full-stack Node.js container (`npm start` → `node server.ts` on port `3000` with `NODE_ENV=production`).
2. Confirm `/api/health` returns `{ "ok": true }`, sign in with a test account, and smoke-test personal expense CRUD, group invite redemption, budgets/goals, simulator save, and optional AI explanation.

### Cost Awareness
- **Firebase Free Tier (Spark)** covers modest daily Firestore reads/writes and Firebase Auth email/Google logins; upgrading to Blaze (pay-as-you-go) or enabling higher Cloud Run / Gemini quotas incurs usage-based charges and should only be enabled after setting GCP budget alerts and approving expected costs.

---

## 9. Demo Experience & Showcase Data Setup (Phase 8)

SpendSphere provides two safe ways to showcase realistic Indian household INR data:

1. **Instant In-App Demo Mode (`Continue with Demo Account`)**: Click **Continue with Demo Account** beneath the Sign In form. Loads the fictional *Sharma Family (Demo)* dataset strictly in browser memory with **zero** Firebase Auth calls, **zero** Firestore writes, and **zero** credentials required.
2. **Optional Controlled CLI Seeder (`scripts/seedDemoData.ts`)**: Populates a fictional Bengaluru household (`Sharma Family (Demo)`) using **real Firebase Authentication** and **unchanged `firestore.rules`**.

### Security & Isolation Guarantees
- Credentials live exclusively in your local `.env` file (never committed to git or bundled into frontend `VITE_*` code).
- The seeder strictly requires fictional RFC 2606 `@spendsphere.example` emails and refuses to run on real personal email addresses.
- All seeded documents use deterministic `demo_*` IDs so rerunning `npm run seed:demo` updates records in place without creating duplicates or touching non-demo data.
- Signed-in `@spendsphere.example` sessions and local demo sessions automatically display a clear **Demo** banner in the header/sidebar with zero special permissions or rule bypasses.

### CLI Seeder Setup Steps (Optional)
1. Enable **Email/Password** sign-in in Firebase Console (**Authentication → Sign-in method**).
2. Copy `.env.example` to `.env` (local only; git-ignored) and set strong private passwords for `DEMO_OWNER_PASSWORD`, `DEMO_MEMBER_PASSWORD`, and `DEMO_VIEWER_PASSWORD`. Set `DEMO_CREATE_MISSING_ACCOUNTS="true"` on the first run (or create the three `@spendsphere.example` users manually in Firebase Console).
3. Preview the dataset totals safely without writing to Firebase:
   ```bash
   npm run seed:demo -- --dry-run
   ```
4. Seed (or safely refresh) the demo data:
   ```bash
   npm run seed:demo
   ```
5. Sign in during your presentation as `aarav.owner@spendsphere.example` (Owner), `priya.member@spendsphere.example` (Member), or `vikram.viewer@spendsphere.example` (Viewer — read-only).

---

## 10. Security & GitHub Integration Readiness

See [`SECURITY_AND_GITHUB.md`](./SECURITY_AND_GITHUB.md) for environment-variable classification, GitHub secret-scanning guidance, Git history inspection steps, and recommended Google Cloud API/referrer restrictions for your Firebase Web API key.
