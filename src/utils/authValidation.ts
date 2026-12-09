/**
 * Pure authentication input validation and safe Firebase Auth error mapping.
 * Kept framework-agnostic so authentication flows are directly unit-testable.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailAddress(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return EMAIL_PATTERN.test(trimmed);
}

export function validateRegistrationInput(
  fullName: string,
  email: string,
  password: string
):
  | { ok: true; displayName: string; email: string }
  | { ok: false; error: string } {
  const trimmedName = fullName.trim();
  const trimmedEmail = email.trim();

  if (!trimmedName) {
    return { ok: false, error: 'Please enter your full name.' };
  }
  if (!isValidEmailAddress(trimmedEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }
  if (password.length > 128) {
    return { ok: false, error: 'Password must be 128 characters or fewer.' };
  }

  return {
    ok: true,
    displayName: trimmedName.slice(0, 80),
    email: trimmedEmail,
  };
}

export function validateLoginInput(
  email: string,
  password: string
): { ok: true; email: string } | { ok: false; error: string } {
  const trimmedEmail = email.trim();
  if (!isValidEmailAddress(trimmedEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { ok: false, error: 'Please enter your password.' };
  }
  return { ok: true, email: trimmedEmail };
}

export function validatePasswordResetInput(
  email: string
): { ok: true; email: string } | { ok: false; error: string } {
  const trimmedEmail = email.trim();
  if (!isValidEmailAddress(trimmedEmail)) {
    return {
      ok: false,
      error: 'Enter the email address associated with your account.',
    };
  }
  return { ok: true, email: trimmedEmail };
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled for this workspace. Enable Email/Password under Firebase Authentication → Sign-in method, or sign in with Google.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try logging in or resetting your password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication servers. Check your connection and try again.';
    default:
      return 'Authentication failed. Please check your details and try again.';
  }
}
