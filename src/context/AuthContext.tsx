import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  auth,
  firebaseConfigError,
  googleProvider,
  isFirebaseConfigured,
} from '../firebase/config';
import {
  mapFirebaseAuthError,
  validateLoginInput,
  validatePasswordResetInput,
  validateRegistrationInput,
} from '../utils/authValidation';

export interface AuthContextValue {
  user: User | null;
  userRevision: number;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  authNotice: string | null;
  signInWithGoogle: () => Promise<boolean>;
  registerWithEmail: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<boolean>;
  loginWithEmail: (email: string, password: string) => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserState: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthMessages: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userRevision, setUserRevision] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(
    isFirebaseConfigured ? null : firebaseConfigError
  );
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setUser(null);
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setUserRevision((prev) => prev + 1);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const clearAuthMessages = useCallback(() => {
    setAuthError(isFirebaseConfigured ? null : firebaseConfigError);
    setAuthNotice(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    if (!isFirebaseConfigured || !auth) {
      setAuthError(
        firebaseConfigError ??
          'Firebase Authentication is not configured in this environment.'
      );
      return false;
    }
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string): Promise<boolean> => {
      if (!isFirebaseConfigured || !auth) {
        setAuthError(
          firebaseConfigError ??
            'Firebase Authentication is not configured in this environment.'
        );
        return false;
      }
      const validation = validateRegistrationInput(fullName, email, password);
      if (!validation.ok) {
        setAuthError(validation.error);
        return false;
      }

      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const credential = await createUserWithEmailAndPassword(
          auth,
          validation.email,
          password
        );
        await updateProfile(credential.user, {
          displayName: validation.displayName,
        });
        try {
          await sendEmailVerification(credential.user);
          setAuthNotice(
            'Account created! A verification email was sent to your inbox.'
          );
        } catch {
          // Verification email delivery failure should not block registration
        }
        setUser(credential.user);
        setUserRevision((prev) => prev + 1);
        return true;
      } catch (error) {
        setAuthError(mapFirebaseAuthError(error));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const loginWithEmail = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      if (!isFirebaseConfigured || !auth) {
        setAuthError(
          firebaseConfigError ??
            'Firebase Authentication is not configured in this environment.'
        );
        return false;
      }
      const validation = validateLoginInput(email, password);
      if (!validation.ok) {
        setAuthError(validation.error);
        return false;
      }

      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        await signInWithEmailAndPassword(auth, validation.email, password);
        return true;
      } catch (error) {
        setAuthError(mapFirebaseAuthError(error));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const requestPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    if (!isFirebaseConfigured || !auth) {
      setAuthError(
        firebaseConfigError ??
          'Firebase Authentication is not configured in this environment.'
      );
      return false;
    }
    const validation = validatePasswordResetInput(email);
    if (!validation.ok) {
      setAuthError(validation.error);
      return false;
    }

    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, validation.email);
      setAuthNotice(
        `Password reset instructions have been sent to ${validation.email}. Check your inbox and spam folder.`
      );
      return true;
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!isFirebaseConfigured || !auth?.currentUser) return;
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice('Verification email resent. Check your inbox.');
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshUserState = useCallback(async () => {
    if (!isFirebaseConfigured || !auth?.currentUser) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await reload(auth.currentUser);
      setUser(auth.currentUser);
      setUserRevision((prev) => prev + 1);
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    if (!isFirebaseConfigured || !auth) return;
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signOut(auth);
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        userRevision,
        authReady,
        authBusy,
        authError,
        authNotice,
        signInWithGoogle,
        registerWithEmail,
        loginWithEmail,
        requestPasswordReset,
        resendVerificationEmail,
        refreshUserState,
        signOutUser,
        clearAuthMessages,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
