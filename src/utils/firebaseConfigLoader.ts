export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

export interface PartialFirebaseConfig {
  apiKey?: unknown;
  authDomain?: unknown;
  projectId?: unknown;
  appId?: unknown;
  storageBucket?: unknown;
  messagingSenderId?: unknown;
  measurementId?: unknown;
  firestoreDatabaseId?: unknown;
}

export type FirebaseConfigResolution =
  | {
      configured: true;
      source: 'env' | 'local_file' | 'mixed';
      config: FirebaseClientConfig;
      missingFields: [];
      errorMessage: null;
    }
  | {
      configured: false;
      source: 'none';
      config: null;
      missingFields: string[];
      errorMessage: string;
    };

export function isPlaceholderConfigValue(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  return (
    upper.startsWith('YOUR_') ||
    upper.startsWith('MY_') ||
    upper.startsWith('CHANGE_ME') ||
    upper.startsWith('<') ||
    upper === 'REPLACE_ME'
  );
}

function readCleanValue(value: unknown): string {
  if (isPlaceholderConfigValue(value)) return '';
  return String(value).trim();
}

/**
 * Resolves public Firebase Web SDK configuration cleanly:
 * 1. Prefers Vite environment variables (`VITE_FIREBASE_*`) when provided.
 * 2. Falls back to optional local `firebase-applet-config.json` (used in AI Studio).
 * 3. Returns a structured error instead of throwing if required keys are missing.
 */
export function resolveFirebaseClientConfig(
  env: Record<string, unknown>,
  fallbackFileConfig?: PartialFirebaseConfig | null
): FirebaseConfigResolution {
  const fromEnv = {
    apiKey: readCleanValue(env.VITE_FIREBASE_API_KEY),
    authDomain: readCleanValue(env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: readCleanValue(env.VITE_FIREBASE_PROJECT_ID),
    appId: readCleanValue(env.VITE_FIREBASE_APP_ID),
    storageBucket: readCleanValue(env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: readCleanValue(env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    measurementId: readCleanValue(env.VITE_FIREBASE_MEASUREMENT_ID),
    firestoreDatabaseId: readCleanValue(env.VITE_FIREBASE_FIRESTORE_DATABASE_ID),
  };

  const fromFile = {
    apiKey: readCleanValue(fallbackFileConfig?.apiKey),
    authDomain: readCleanValue(fallbackFileConfig?.authDomain),
    projectId: readCleanValue(fallbackFileConfig?.projectId),
    appId: readCleanValue(fallbackFileConfig?.appId),
    storageBucket: readCleanValue(fallbackFileConfig?.storageBucket),
    messagingSenderId: readCleanValue(fallbackFileConfig?.messagingSenderId),
    measurementId: readCleanValue(fallbackFileConfig?.measurementId),
    firestoreDatabaseId: readCleanValue(fallbackFileConfig?.firestoreDatabaseId),
  };

  const merged: FirebaseClientConfig = {
    apiKey: fromEnv.apiKey || fromFile.apiKey,
    authDomain: fromEnv.authDomain || fromFile.authDomain,
    projectId: fromEnv.projectId || fromFile.projectId,
    appId: fromEnv.appId || fromFile.appId,
    storageBucket: fromEnv.storageBucket || fromFile.storageBucket || undefined,
    messagingSenderId:
      fromEnv.messagingSenderId || fromFile.messagingSenderId || undefined,
    measurementId: fromEnv.measurementId || fromFile.measurementId || undefined,
    firestoreDatabaseId:
      fromEnv.firestoreDatabaseId || fromFile.firestoreDatabaseId || undefined,
  };

  const requiredFields: Array<{ key: keyof FirebaseClientConfig; envName: string }> = [
    { key: 'apiKey', envName: 'VITE_FIREBASE_API_KEY' },
    { key: 'authDomain', envName: 'VITE_FIREBASE_AUTH_DOMAIN' },
    { key: 'projectId', envName: 'VITE_FIREBASE_PROJECT_ID' },
    { key: 'appId', envName: 'VITE_FIREBASE_APP_ID' },
  ];

  const missingFields = requiredFields
    .filter((field) => !merged[field.key])
    .map((field) => field.envName);

  if (missingFields.length > 0) {
    return {
      configured: false,
      source: 'none',
      config: null,
      missingFields,
      errorMessage: `Firebase client configuration is missing (${missingFields.join(', ')}). Copy .env.example to .env or provide a local firebase-applet-config.json file. You can still explore the app via "Continue with Demo Account".`,
    };
  }

  const usedEnv =
    Boolean(fromEnv.apiKey) ||
    Boolean(fromEnv.authDomain) ||
    Boolean(fromEnv.projectId) ||
    Boolean(fromEnv.appId);
  const usedFile =
    (!fromEnv.apiKey && Boolean(fromFile.apiKey)) ||
    (!fromEnv.authDomain && Boolean(fromFile.authDomain)) ||
    (!fromEnv.projectId && Boolean(fromFile.projectId)) ||
    (!fromEnv.appId && Boolean(fromFile.appId));

  const source: 'env' | 'local_file' | 'mixed' =
    usedEnv && usedFile ? 'mixed' : usedEnv ? 'env' : 'local_file';

  return {
    configured: true,
    source,
    config: merged,
    missingFields: [],
    errorMessage: null,
  };
}
