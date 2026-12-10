import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { RouteId } from '../../types/finance';

interface NavItem {
  id: RouteId;
  label: string;
  section: 'overview' | 'planning' | 'workspace';
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', section: 'overview', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', section: 'overview', icon: ArrowLeftRight },
  { id: 'family-hub', label: 'Family Hub', section: 'overview', icon: Users },
  { id: 'analytics', label: 'Analytics', section: 'planning', icon: BarChart3 },
  { id: 'budgets', label: 'Budgets', section: 'planning', icon: Wallet },
  {
    id: 'simulator',
    label: 'Impact Simulator',
    section: 'planning',
    icon: SlidersHorizontal,
  },
  { id: 'settings', label: 'Settings', section: 'workspace', icon: Settings },
];

const ROUTE_TITLES: Record<RouteId, string> = {
  dashboard: 'Dashboard',
  transactions: 'Transactions',
  'family-hub': 'Family Hub',
  analytics: 'Analytics',
  budgets: 'Budgets',
  simulator: 'Financial Impact Simulator',
  settings: 'Settings',
};

interface AppShellProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  householdName: string;
  displayName: string;
  isAuthenticated: boolean;
  isDemoAccount?: boolean;
  isLocalDemoSession?: boolean;
  onResetDemo?: () => void;
  onExitDemo?: () => void;
  authReady: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenAddExpense: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeRoute,
  onNavigate,
  householdName,
  displayName,
  isAuthenticated,
  isDemoAccount = false,
  isLocalDemoSession = false,
  onResetDemo,
  onExitDemo,
  authReady,
  authBusy,
  onSignIn,
  onSignOut,
  onOpenAddExpense,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleSelectRoute = (route: RouteId) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const renderNavSection = (section: NavItem['section'], heading: string) => {
    const items = NAV_ITEMS.filter((item) => item.section === section);
    return (
      <div className="space-y-1">
        <p className="px-3 pb-1.5 text-xs font-medium text-slate-400">{heading}</p>
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectRoute(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#0D6E52]/10 text-[#0D6E52]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-[#0D6E52]' : 'text-slate-400'
                }`}
                aria-hidden={true}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand mark */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200/80 shrink-0">
        <button
          type="button"
          onClick={() => handleSelectRoute('dashboard')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span
            className="flex h-7 w-7 items-center justify-center rounded-md bg-[#132238] text-white"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4 fill-none stroke-current"
              strokeWidth="2.2"
            >
              <circle cx="12" cy="12" r="8" />
              <path d="M9 9.5h6M9 12.5h5M10.5 9.5c2 0 3.2 1 3.2 2.4 0 1.3-1 2.2-2.7 2.4L14.2 17" />
            </svg>
          </span>
          <span
            className="text-[17px] font-bold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            SpendSphere
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Navigation links */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
      >
        {renderNavSection('overview', 'Ledger & Circles')}
        {renderNavSection('planning', 'Intelligence & Planning')}
        {renderNavSection('workspace', 'Preferences')}
      </nav>

      {/* Account & Workspace Footer */}
      <div className="px-4 py-4 border-t border-slate-200/80 bg-slate-50/60 shrink-0 space-y-2.5">
        {!authReady ? (
          <div className="space-y-1.5 animate-pulse">
            <div className="h-3.5 w-28 bg-slate-200 rounded" />
            <div className="h-3 w-36 bg-slate-100 rounded" />
          </div>
        ) : isAuthenticated ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
                {isDemoAccount && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-800 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">
                    Demo
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 truncate">
                {householdName} ·{' '}
                {isLocalDemoSession
                  ? 'Local demo only'
                  : isDemoAccount
                    ? 'Fictional demo'
                    : 'Cloud synced'}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              disabled={authBusy}
              aria-label={isLocalDemoSession ? 'Exit demo mode' : 'Sign out'}
              title={isLocalDemoSession ? 'Exit demo mode' : 'Sign out'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={authBusy}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-[#132238] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{authBusy ? 'Signing in...' : 'Sign In / Register'}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#132238] focus:text-white focus:rounded-lg focus:text-sm"
      >
        Skip to main content
      </a>

      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200/90 z-30">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 shadow-xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur-xs border-b border-slate-200/90 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden flex h-11 w-11 -ml-2 items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap shrink-0">
                {householdName}
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {ROUTE_TITLES[activeRoute]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenAddExpense}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Log Expense</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#132238] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{authBusy ? 'Signing in...' : 'Sign In'}</span>
              </button>
            )}
          </div>
        </header>

        {isAuthenticated && isDemoAccount && (
          <div
            role="status"
            className="bg-amber-50 border-b border-amber-200/80 px-4 sm:px-6 lg:px-8 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              {isLocalDemoSession ? (
                <>
                  <strong className="font-semibold">Demo Mode:</strong> Viewing fictional Indian
                  household showcase data in an isolated local session — zero writes to Firestore or
                  real user accounts.
                </>
              ) : (
                <>
                  <strong className="font-semibold">Demo Account:</strong> Viewing fictional Indian
                  household showcase data. Standard Firebase permissions apply and changes stay
                  isolated inside this demo account.
                </>
              )}
            </span>
            {isLocalDemoSession && (
              <div className="flex items-center gap-2 shrink-0">
                {onResetDemo && (
                  <button
                    type="button"
                    onClick={onResetDemo}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Reset Demo</span>
                  </button>
                )}
                {onExitDemo && (
                  <button
                    type="button"
                    onClick={onExitDemo}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#132238] hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LogOut className="h-3 w-3" aria-hidden="true" />
                    <span>Exit Demo</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 focus:outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
