# SpendSphere — Security & GitHub Repository Readiness Guide

This document explains how SpendSphere classifies configuration values, keeps secrets out of GitHub, handles Firebase Web API keys safely, and responds to secret-scanning alerts.

---

## 1. Public Client Configuration vs. Private Secrets

| Variable / File | Classification | Where It Lives | Safe in Frontend Bundle? |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | **Public client configuration** | `.env` (local) / CI build variables / AI Studio local `firebase-applet-config.json` | **Yes** — Firebase Web SDK identifiers are always sent to the browser so users can sign in and talk to Firestore. Still restrict the key in Google Cloud Console (see Section 5). |
| `firebase-applet-config.json` | **Public client configuration** (gitignored for GitHub safety) | Kept locally in AI Studio runtime only; excluded from Git via `.gitignore` so GitHub Secret Scanning is not triggered | **Yes (client identifiers only)** — Never commit real project files to GitHub; use `firebase-applet-config.example.json` or `.env.example` as templates. |
| `GEMINI_API_KEY` | **Secret credential** | Server-side environment only (`process.env.GEMINI_API_KEY` in AI Studio Secrets panel or host server env) | **NEVER** — Must never be prefixed with `VITE_` or committed to Git. |
| `FIREBASE_API_KEY` (optional server override) | **Public client key used server-side** | Server-side environment (`server.ts`) for Firebase Identity Toolkit token verification | Optional server override; falls back to `VITE_FIREBASE_API_KEY` or local `firebase-applet-config.json`. |
| `DEMO_OWNER_PASSWORD`, `DEMO_MEMBER_PASSWORD`, `DEMO_VIEWER_PASSWORD` | **Secret credentials (local CLI only)** | Local `.env` file only (gitignored) for optional `npm run seed:demo` | **NEVER** — Never prefix with `VITE_` or commit to Git. Note: the in-app **Continue with Demo Account** button runs strictly in browser memory and requires zero passwords or env vars. |
| Firebase Admin SDK / Service Account JSON (`*service-account*.json`, `*firebase-adminsdk*.json`, `*.pem`, `*.key`) | **Privileged secret credential** | Not used by SpendSphere; strictly excluded in `.gitignore` | **NEVER** — Grants full bypass of Firestore Security Rules. |

---

## 2. Local Setup Without Committing Real Credentials

1. Copy `.env.example` to `.env` (`.env` is gitignored):
   ```bash
   cp .env.example .env
   ```
2. Configure your Firebase client values using **either**:
   - **Recommended for GitHub clones / CI**: Fill in the `VITE_FIREBASE_*` values in `.env`.
   - **AI Studio workspace**: Keep the platform-provisioned local `firebase-applet-config.json` on disk (already excluded by `.gitignore`).
3. Configure `GEMINI_API_KEY` in `.env` (locally) or in the AI Studio **Secrets** panel (hosted) if you want the optional AI explanation route (`POST /api/insights/explain`). If omitted, all deterministic analytics, budgets, goals, and simulator features continue working normally.
4. If Firebase configuration is missing in a fresh clone, SpendSphere does not crash: it shows a clear setup message on the Sign In card while keeping **Continue with Demo Account** fully usable.

---

## 3. Configuring GitHub Safely

Before synchronizing or changing repository visibility:

1. **Keep `.gitignore` intact**: `.gitignore` excludes `.env`, `.env.*`, `firebase-applet-config.json`, `*service-account*.json`, `*firebase-adminsdk*.json`, `*credentials*.json`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, and `dist/`.
2. **Untrack previously committed config files (if already in your GitHub repo)**:
   `.gitignore` only ignores *untracked* files. If `firebase-applet-config.json` was committed earlier, untrack it from future commits without deleting your local file:
   ```bash
   git rm --cached firebase-applet-config.json
   ```
3. **Enable GitHub Secret Scanning & Push Protection**:
   - In GitHub: **Repository → Settings → Code security and analysis** → enable **Secret scanning** and **Push protection** (blocks accidental secret pushes before they land in Git history).
4. **Use GitHub Actions Secrets / Environment Variables for CI**:
   - Store any build or deploy variables in **Settings → Secrets and variables → Actions** rather than committing `.env` or `firebase-applet-config.json`.

---

## 4. Responding to a Detected Secret & Git History Exposure

> **Important:** Making a GitHub repository private or deleting a file in a new commit does **not** remove credentials that were already committed to earlier Git history or potentially scraped while the repository was public.

### Check Git History Locally (Read-Only)
Because AI Studio's sandbox does not contain your external `.git` history, inspect your GitHub clone locally using:
```bash
git log --all --full-history -- firebase-applet-config.json .env
git log -S "AIza" --oneline --all
```

### Safe Remediation Plan If Found in History
1. **Treat any true secret (`GEMINI_API_KEY`, service accounts, passwords)** as compromised immediately: revoke/rotate it first in Google Cloud / Firebase Console before touching Git history.
2. **For the Firebase Web API key (`apiKey` in `firebase-applet-config.json`)**: Follow Section 5 below (restrict first, and rotate only if you want to invalidate the historical string completely).
3. **Optional Git History Cleanup (only after explicit review & backup)**:
   - Use `git filter-repo` (preferred over `git filter-branch`) on a fresh mirror clone to purge `firebase-applet-config.json` from historical commits, followed by a coordinated force-push (`git push --force-with-lease --all` and `--tags`).
   - Notify any collaborators to re-clone after history rewriting, and verify the GitHub secret-scanning alert is resolved.

---

## 5. Firebase Web API Key: Restrict vs. Rotate (Requires Your Manual Approval)

Firebase Web API keys (`AIza...`) are **project identifiers**, not privileged admin secrets. Anyone who opens your live website can inspect the Web API key in browser network requests. Security in Firebase comes from **Firebase Authentication** and **Firestore Security Rules** (`firestore.rules`), both of which remain strictly enforced in SpendSphere.

However, an unrestricted Web API key could still be abused to call **other enabled Google Cloud APIs** on your project or trigger quota abuse from unauthorized origins.

### Recommended Manual Steps in Google Cloud & Firebase Console
1. **Apply Key Restrictions (Recommended Immediately — Zero Downtime If Configured Carefully)**:
   - Open **Google Cloud Console → APIs & Services → Credentials** and select your Firebase Browser API key.
   - **Application restrictions → Websites (HTTP referrers)**: Allow only your trusted domains (e.g., your AI Studio preview/shared URLs, custom production domain, and `http://localhost:3000/*` for local dev).
     - *Note*: Because `server.ts` calls Firebase Identity Toolkit (`accounts:lookup`) from Node.js without a browser `Referer` header, if you apply strict HTTP referrer restrictions to the browser key, create a separate **server-only** unrestricted-referrer (IP- or API-restricted to Identity Toolkit API only) key and set it as `FIREBASE_API_KEY` on the server.
   - **API restrictions → Restrict key**: Allow **only** the APIs SpendSphere uses:
     - `Identity Toolkit API`
     - `Token Service API`
     - `Cloud Firestore API`
     - *(Do NOT allow Gemini / Generative Language API on this browser key!)*
2. **Verify Firebase Authentication Settings**:
   - In **Firebase Console → Authentication → Settings → Authorized domains**, ensure only your intended domains are listed.
   - Confirm **Email/Password** and **Google** sign-in providers match your intended setup.
   - Consider enabling **Firebase App Check** (reCAPTCHA Enterprise) in the future to protect Firestore/Auth quotas from automated abuse.
3. **Optional Key Rotation (Only After Approving Downtime / Config Update)**:
   - Rotating the Firebase Web API key is optional once API + referrer restrictions are applied and `firestore.rules` are verified, **unless** you want to invalidate the previously exposed key string completely (for example, to close a GitHub alert permanently).
   - If you choose to rotate: create a new restricted key in Google Cloud Console, update `VITE_FIREBASE_API_KEY` (and local `firebase-applet-config.json` / AI Studio configuration), verify login and Firestore work, and only then delete the old key.

---

## 6. Remaining Security Risks to Monitor

- **Transitive Dependency Advisory (`@grpc/grpc-js`)**: `bun audit` currently flags `@grpc/grpc-js@1.9.16` pulled transitively by `firebase@13.4.0` (`firebase > @firebase/firestore-compat > @firebase/firestore > @grpc/grpc-js`). SpendSphere uses only the browser modular Web SDK over HTTPS and does not expose a Node gRPC server, so this path is not reachable in the browser runtime; upgrade `firebase` when a patched upstream release is ready and tested.
- **In-Memory Rate Limiter**: `server.ts` enforces per-user rate limiting (8 requests/minute) in process memory, which resets on server restart and does not synchronize across multiple horizontal replicas.
- **Unverified External Git History**: Because `.git` is not present inside the AI Studio sandbox, historical commits on GitHub must be checked directly on GitHub or your local Git clone.
