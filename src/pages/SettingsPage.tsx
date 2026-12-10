import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Info,
  LogIn,
  LogOut,
  MailCheck,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { AppSettings, NumberingStyle, ViewStatus } from '../types/finance';
import { formatINR } from '../utils/format';
import { PageHeader } from '../components/ui/PageHeader';

interface SettingsPageProps {
  settings: AppSettings;
  viewStatus: ViewStatus;
  isAuthenticated: boolean;
  isDemoAccount?: boolean;
  isLocalDemoSession?: boolean;
  userEmail: string | null;
  emailVerified: boolean;
  authBusy: boolean;
  authNotice: string | null;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onResendVerification: () => Promise<void>;
  onRefreshAccountStatus: () => Promise<void>;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onResetSessionData: () => void;
  onSetViewStatus: (status: ViewStatus) => void;
}

export function SettingsPage({
  settings,
  viewStatus,
  isAuthenticated,
  isDemoAccount = false,
  isLocalDemoSession = false,
  userEmail,
  emailVerified,
  authBusy,
  authNotice,
  authError,
  onSignIn,
  onSignOut,
  onResendVerification,
  onRefreshAccountStatus,
  onUpdateSettings,
  onResetSessionData,
  onSetViewStatus,
}: SettingsPageProps) {
  const [formState, setFormState] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    setFormState(settings);
  }, [settings]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingRef.current || saving) return;
    if (!formState.displayName.trim() || !formState.householdName.trim()) {
      setValidationError('Display name and household name cannot be empty.');
      return;
    }
    savingRef.current = true;
    setValidationError(null);
    setSaving(true);
    try {
      await onUpdateSettings({
        ...formState,
        displayName: formState.displayName.trim().slice(0, 80),
        householdName: formState.householdName.trim().slice(0, 80),
      });
      setSavedFeedback(
        isLocalDemoSession
          ? 'Preferences updated for this local demo session (no database writes).'
          : isAuthenticated
            ? 'Preferences saved to your Firestore profile.'
            : 'Preferences updated for this browser session.'
      );
      window.setTimeout(() => setSavedFeedback(null), 3500);
    } catch (error) {
      setValidationError(
        error instanceof Error ? error.message : 'Unable to save preferences right now.'
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <PageHeader
        title="Settings"
        subtitle="Manage your SpendSphere account session, email verification status, Indian Rupee formatting, and workspace preferences."
      />

      {/* Account Session & Email Verification Section */}
      <section className="bg-white border border-slate-200/90 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Account & Authentication
              </h2>
              {isAuthenticated && isDemoAccount && (
                <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-800 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded">
                  Demo Account
                </span>
              )}
            </div>
            {isAuthenticated ? (
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                {isLocalDemoSession ? (
                  <>
                    Exploring local demo session as{' '}
                    <strong className="font-medium text-slate-900">
                      {settings.displayName} ({userEmail ?? 'demo-owner@demo.spendsphere.local'})
                    </strong>
                    . All demo data stays strictly in browser memory with zero reads or writes to
                    real Firebase accounts or Cloud Firestore.
                  </>
                ) : (
                  <>
                    Signed in as{' '}
                    <strong className="font-medium text-slate-900">
                      {userEmail ?? settings.displayName}
                    </strong>{' '}
                    ·{' '}
                    <span
                      className={
                        emailVerified
                          ? 'font-medium text-emerald-700'
                          : 'font-medium text-amber-700'
                      }
                    >
                      {emailVerified ? 'Email verified' : 'Email not yet verified'}
                    </span>
                    .{' '}
                    {isDemoAccount
                      ? 'This fictional showcase account uses standard Firestore isolation and has zero access to real user records.'
                      : 'Personal expenses are isolated under your UID in Firestore.'}
                  </>
                )}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Not signed in. Log in or register with Email & Password or Google to save personal expenses and join shared groups.
              </p>
            )}
          </div>
          {isAuthenticated ? (
            <button
              type="button"
              onClick={onSignOut}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isLocalDemoSession ? 'Exit Demo' : 'Sign Out'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#132238] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{authBusy ? 'Signing in...' : 'Sign In / Register'}</span>
            </button>
          )}
        </div>

        {isAuthenticated && !emailVerified && !isLocalDemoSession && (
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600 leading-relaxed">
              Verify your email address if you want to redeem email-restricted group invitations.
              Open link/code invitations work immediately.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void onResendVerification()}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0D6E52] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resend Verification</span>
              </button>
              <button
                type="button"
                onClick={() => void onRefreshAccountStatus()}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh Status</span>
              </button>
            </div>
          </div>
        )}

        {authNotice && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
          >
            {authNotice}
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {authError}
          </div>
        )}
      </section>

      <form onSubmit={handleSave} className="space-y-6" noValidate>
        {validationError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
          >
            {validationError}
          </div>
        )}

        {savedFeedback && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 flex items-center gap-2"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{savedFeedback}</span>
          </div>
        )}

        {/* Household & Profile Identity */}
        <section className="bg-white border border-slate-200/90 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Household & Profile Labels
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Saved to your owner-only Firestore workspace profile when signed in
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Your Display Name
              </label>
              <input
                id="settings-display-name"
                type="text"
                maxLength={80}
                value={formState.displayName}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, displayName: e.target.value }))
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
              />
            </div>

            <div>
              <label
                htmlFor="settings-household-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Primary Household Label
              </label>
              <input
                id="settings-household-name"
                type="text"
                maxLength={80}
                value={formState.householdName}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, householdName: e.target.value }))
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
              />
            </div>
          </div>
        </section>

        {/* Currency & Budget Formatting */}
        <section className="bg-white border border-slate-200/90 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Rupee Formatting & Cycle Rules
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Choose how Indian Rupee amounts and monthly thresholds are displayed
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-numbering"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Number Grouping Format
              </label>
              <select
                id="settings-numbering"
                value={formState.numberingStyle}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    numberingStyle: e.target.value as NumberingStyle,
                  }))
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
              >
                <option value="indian">Indian system (₹1,24,500)</option>
                <option value="international">International grouping (₹124,500)</option>
              </select>
              <p className="mt-1.5 text-xs text-slate-500 tabular-figure">
                Preview: {formatINR(624500, formState.numberingStyle)}
              </p>
            </div>

            <div>
              <label
                htmlFor="settings-cycle-day"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Monthly Budget Cycle Start Day
              </label>
              <select
                id="settings-cycle-day"
                value={formState.cycleStartDay}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    cycleStartDay: Number(e.target.value),
                  }))
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
              >
                {[1, 5, 7, 10, 15, 25].map((day) => (
                  <option key={day} value={day}>
                    Day {day} of each month
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-warning-threshold"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Budget Caution Threshold ({formState.budgetWarningThreshold}%)
            </label>
            <input
              id="settings-warning-threshold"
              type="range"
              min={70}
              max={95}
              step={5}
              value={formState.budgetWarningThreshold}
              onChange={(e) =>
                setFormState((prev) => ({
                  ...prev,
                  budgetWarningThreshold: Number(e.target.value),
                }))
              }
              className="spend-slider w-full max-w-sm mt-1"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </section>
      </form>

      {/* Data Isolation & UI State Verification */}
      <section className="bg-white border border-slate-200/90 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <Info className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Data Storage & Privacy Architecture
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Private expenses, personal budgets, savings goals, and saved simulator scenarios live
              under{' '}
              <code className="font-mono text-slate-800">users/&#123;uid&#125;</code> and are
              never accessible by group members. Shared groups, canonical member roles (
              <code className="font-mono text-slate-800">groups/&#123;groupId&#125;/members</code>),
              expiring invitation tokens, shared expenses, group budgets, and group goals are
              persisted in Cloud Firestore and protected by server-enforced Firestore Security Rules.
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Preview UI Loading & Error States
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Test skeleton loaders and error recovery across views without affecting your saved Firestore records.
            </p>
          </div>
          <div
            role="group"
            aria-label="Preview application data state"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0"
          >
            {(['ready', 'loading', 'error'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => onSetViewStatus(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  viewStatus === status
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status === 'ready'
                  ? 'Normal'
                  : status === 'loading'
                  ? 'Loading'
                  : 'Error'}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Reset Workspace Preview State
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Resets local UI preview states and display defaults without deleting any saved Firestore expenses, groups, budgets, or goals.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetSessionData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Preview State</span>
          </button>
        </div>
      </section>
    </div>
  );
}
