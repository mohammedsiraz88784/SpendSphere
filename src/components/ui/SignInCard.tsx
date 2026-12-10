import React, { useRef, useState } from 'react';
import { Check, Lock, LogIn, Mail, Play, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useDemoSession } from '../../context/DemoSessionContext';

type AuthMode = 'login' | 'register' | 'reset';

interface SignInCardProps {
  title?: string;
  description?: string;
  compact?: boolean;
  onSuccess?: () => void;
}

export function SignInCard({
  title = 'Sign in to SpendSphere',
  description = 'Authenticate with Email & Password or Google to access your private ledger and shared family groups.',
  compact = false,
  onSuccess,
}: SignInCardProps) {
  const {
    authBusy,
    authError,
    authNotice,
    signInWithGoogle,
    registerWithEmail,
    loginWithEmail,
    requestPasswordReset,
    clearAuthMessages,
  } = useAuth();
  const { demoError, enterDemoMode, clearDemoError } = useDemoSession();

  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    clearAuthMessages();
    clearDemoError();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || authBusy) return;
    setLocalError(null);

    if (mode === 'register' && password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    submittingRef.current = true;
    try {
      if (mode === 'register') {
        const ok = await registerWithEmail(fullName, email, password);
        if (ok && onSuccess) onSuccess();
        return;
      }

      if (mode === 'login') {
        const ok = await loginWithEmail(email, password);
        if (ok && onSuccess) onSuccess();
        return;
      }

      await requestPasswordReset(email);
    } finally {
      submittingRef.current = false;
    }
  };

  const handleGoogleClick = async () => {
    if (submittingRef.current || authBusy) return;
    submittingRef.current = true;
    setLocalError(null);
    try {
      const ok = await signInWithGoogle();
      if (ok && onSuccess) onSuccess();
    } finally {
      submittingRef.current = false;
    }
  };

  const handleDemoClick = () => {
    if (submittingRef.current || authBusy) return;
    setLocalError(null);
    clearAuthMessages();
    clearDemoError();
    const ok = enterDemoMode();
    if (ok && onSuccess) onSuccess();
  };

  const displayedError = localError || authError || demoError;

  return (
    <div
      className={
        compact
          ? 'space-y-5'
          : 'bg-white border border-slate-200/90 rounded-xl p-6 sm:p-8 max-w-md mx-auto space-y-5'
      }
    >
      {!compact && (
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#0D6E52]/10 text-[#0D6E52]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-600 leading-relaxed">{description}</p>
        </div>
      )}

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Authentication mode"
        className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
      >
        {(
          [
            { id: 'login', label: 'Log In' },
            { id: 'register', label: 'Register' },
            { id: 'reset', label: 'Reset' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mode === tab.id}
            onClick={() => switchMode(tab.id)}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {displayedError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 leading-relaxed flex items-start justify-between gap-2"
        >
          <span>{displayedError}</span>
          {demoError && (
            <button
              type="button"
              onClick={clearDemoError}
              className="text-[11px] font-semibold text-red-800 underline hover:text-red-950 shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {authNotice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 flex items-start gap-2 leading-relaxed"
        >
          <Check className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{authNotice}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        {mode === 'register' && (
          <div>
            <label
              htmlFor="auth-full-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Full Name
            </label>
            <input
              id="auth-full-name"
              type="text"
              autoComplete="name"
              maxLength={80}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Aarav Deshmukh"
              required
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0D6E52]"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Email Address
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            required
            className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0D6E52]"
          />
        </div>

        {mode !== 'reset' && (
          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === 'register' ? 'At least 6 characters' : 'Enter your password'
              }
              required
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0D6E52]"
            />
          </div>
        )}

        {mode === 'register' && (
          <div>
            <label
              htmlFor="auth-confirm-password"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Confirm Password
            </label>
            <input
              id="auth-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              required
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0D6E52]"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={authBusy}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
        >
          {mode === 'register' ? (
            <>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>{authBusy ? 'Creating account...' : 'Create Account'}</span>
            </>
          ) : mode === 'reset' ? (
            <>
              <Mail className="h-4 w-4" aria-hidden="true" />
              <span>{authBusy ? 'Sending link...' : 'Send Password Reset Email'}</span>
            </>
          ) : (
            <>
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{authBusy ? 'Signing in...' : 'Log In'}</span>
            </>
          )}
        </button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-slate-200" />
        <span className="px-3 text-xs text-slate-400">or</span>
        <div className="flex-grow border-t border-slate-200" />
      </div>

      <button
        type="button"
        onClick={() => void handleGoogleClick()}
        disabled={authBusy}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
          />
          <path
            fill="#34A853"
            d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
          />
          <path
            fill="#EA4335"
            d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
          />
        </svg>
        <span>Continue with Google</span>
      </button>

      <div className="pt-1 space-y-1.5">
        <button
          type="button"
          onClick={handleDemoClick}
          disabled={authBusy}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-amber-950 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
        >
          <Play className="h-4 w-4 text-amber-700" aria-hidden="true" />
          <span>Continue with Demo Account</span>
        </button>
        <p className="text-[11px] text-slate-500 text-center leading-relaxed">
          Explores realistic fictional Indian household data locally in your browser — no sign-up or database writes.
        </p>
      </div>

      <p className="text-[11px] text-slate-500 text-center leading-relaxed">
        Private expenses stay isolated under your UID. Shared expenses are only visible to the specific group you choose.
      </p>
    </div>
  );
}
