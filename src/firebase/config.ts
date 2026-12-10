import { initializeApp, type FirebaseApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import {
  resolveFirebaseClientConfig,
  type PartialFirebaseConfig,
} from '../utils/firebaseConfigLoader';

// Optional local fallback for AI Studio / local dev without breaking builds when
// firebase-applet-config.json is excluded from a clean GitHub clone.
const optionalLocalConfigs = import.meta.glob<{ default: PartialFirebaseConfig }>(
  '../../firebase-applet-config.json',
  { eager: true }
);
const localFileConfig =
  Object.values(optionalLocalConfigs)[0]?.default ?? null;

const resolvedConfig = resolveFirebaseClientConfig(
  (import.meta.env ?? {}) as Record<string, unknown>,
  localFileConfig
);

export const isFirebaseConfigured = resolvedConfig.configured;
export const firebaseConfigError = resolvedConfig.errorMessage;
export const firebaseConfigSource = resolvedConfig.source;

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (resolvedConfig.configured) {
  appInstance = initializeApp(resolvedConfig.config);
  dbInstance = resolvedConfig.config.firestoreDatabaseId
    ? getFirestore(appInstance, resolvedConfig.config.firestoreDatabaseId)
    : getFirestore(appInstance);
  authInstance = getAuth(appInstance);
}

// Exported instances are guaranteed non-null whenever isFirebaseConfigured is true.
// Entry points (AuthContext, App, aiInsightsClient) check isFirebaseConfigured before use.
export const db = dbInstance as Firestore;
export const auth = authInstance as Auth;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    authenticated: boolean;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    providerIds: string[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = authInstance?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      authenticated: Boolean(currentUser),
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      providerIds:
        currentUser?.providerData?.map((provider) => provider.providerId) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
