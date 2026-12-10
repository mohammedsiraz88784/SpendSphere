import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { validateAndSanitizeExplainBody } from './src/utils/aiPayloadValidator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_EXPLANATION_MODEL = 'gemini-4-hydrogen';

interface FirebaseAppletConfig {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseWebApiKey(): string | null {
  const envKey = (
    process.env.FIREBASE_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ''
  ).trim();
  if (
    envKey.length > 0 &&
    !envKey.toUpperCase().startsWith('YOUR_') &&
    !envKey.toUpperCase().startsWith('MY_')
  ) {
    return envKey;
  }

  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    return typeof parsed.apiKey === 'string' && parsed.apiKey.length > 0
      ? parsed.apiKey
      : null;
  } catch {
    return null;
  }
}

/**
 * Verifies a Firebase Auth ID token directly against Firebase Identity Toolkit.
 * Fails closed whenever the token is missing, malformed, expired, or revoked.
 */
async function verifyFirebaseIdToken(
  authHeader: string | undefined
): Promise<{ uid: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    return null;
  }

  const firebaseApiKey = loadFirebaseWebApiKey();
  if (!firebaseApiKey) {
    return null;
  }

  try {
    const lookupResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupResponse.ok) {
      return null;
    }
    const lookupJson = (await lookupResponse.json()) as {
      users?: Array<{ localId?: string }>;
    };
    const localId = lookupJson.users?.[0]?.localId;
    if (typeof localId !== 'string' || localId.length === 0) {
      return null;
    }
    return { uid: localId };
  } catch {
    return null;
  }
}

// Bounded per-user sliding-window rate limiter to protect Gemini quota and server memory
const rateLimitBuckets = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 8;
const MAX_TRACKED_BUCKETS = 1000;

function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  if (rateLimitBuckets.size >= MAX_TRACKED_BUCKETS) {
    for (const [key, list] of rateLimitBuckets.entries()) {
      const fresh = list.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (fresh.length === 0) {
        rateLimitBuckets.delete(key);
      } else {
        rateLimitBuckets.set(key, fresh);
      }
    }
  }
  const timestamps = (rateLimitBuckets.get(uid) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitBuckets.set(uid, timestamps);
    return false;
  }
  timestamps.push(now);
  rateLimitBuckets.set(uid, timestamps);
  return true;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/insights/explain', async (req: Request, res: Response) => {
    const authResult = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authResult) {
      res.status(401).json({
        error: 'Authentication required. Please sign in and try again.',
      });
      return;
    }

    if (!checkRateLimit(authResult.uid)) {
      res.status(429).json({
        error: 'Too many explanation requests. Please wait a minute before trying again.',
      });
      return;
    }

    const validated = validateAndSanitizeExplainBody(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'Gemini explanation service is not configured yet. Deterministic analytics above remain fully available.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const prompt = [
        'Explain the following aggregated INR spending, budget, and savings goal summary for an Indian household or individual.',
        'Strict rules:',
        '1. Use ONLY the exact numbers provided in the JSON below. Never invent, extrapolate, or recalculate new financial totals.',
        '2. Clearly distinguish observed facts (actual spent, budget limits) from linear pace projections, and never present projections as guaranteed outcomes.',
        '3. Keep tone calm, clear, non-judgmental, and practical. Format rupees using INR (₹).',
        '4. Do NOT provide regulated investment, tax, insurance, or legal advice.',
        '',
        'Aggregated Summary JSON:',
        JSON.stringify(validated.data, null, 2),
      ].join('\n');

      const response = await ai.models.generateContent({
        model: GEMINI_EXPLANATION_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a transparent financial literacy explainer for SpendSphere. You explain pre-computed aggregated INR budget and goal numbers in plain language. You must never invent numbers, never guarantee future savings, and never give regulated investment, tax, or legal advice.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description:
                  '2-3 plain-language sentences summarizing the provided aggregated numbers.',
              },
              keyTakeaways: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  '2 to 4 concise bullet points referencing only the provided numbers.',
              },
              practicalFocusAreas: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  '2 to 3 gentle, non-prescriptive focus ideas aligned with the budgets and goals.',
              },
              disclaimer: {
                type: Type.STRING,
                description:
                  'One-sentence reminder that this explanation is AI-generated from aggregated totals, pace forecasts are estimates, and this is not financial advice.',
              },
            },
            required: [
              'summary',
              'keyTakeaways',
              'practicalFocusAreas',
              'disclaimer',
            ],
          },
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'The explanation model returned an empty response. Please try again.',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        summary?: unknown;
        keyTakeaways?: unknown;
        practicalFocusAreas?: unknown;
        disclaimer?: unknown;
      };

      if (
        typeof parsed.summary !== 'string' ||
        !Array.isArray(parsed.keyTakeaways) ||
        !Array.isArray(parsed.practicalFocusAreas) ||
        typeof parsed.disclaimer !== 'string'
      ) {
        res.status(502).json({
          error: 'Unable to parse structured explanation from the AI model.',
        });
        return;
      }

      res.json({
        summary: parsed.summary.trim(),
        keyTakeaways: parsed.keyTakeaways
          .filter((item): item is string => typeof item === 'string')
          .slice(0, 4),
        practicalFocusAreas: parsed.practicalFocusAreas
          .filter((item): item is string => typeof item === 'string')
          .slice(0, 3),
        disclaimer: parsed.disclaimer.trim(),
        model: GEMINI_EXPLANATION_MODEL,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Gemini explanation route error:', message);
      res.status(502).json({
        error:
          'Unable to generate an AI explanation right now. Your deterministic analytics above are unaffected.',
      });
    }
  });

  // Frontend serving: Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`SpendSphere server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
