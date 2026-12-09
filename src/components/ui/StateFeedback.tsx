import React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';

interface LoadingSkeletonProps {
  variant?: 'dashboard' | 'table' | 'cards';
  rows?: number;
}

export function LoadingSkeleton({ variant = 'table', rows = 5 }: LoadingSkeletonProps) {
  if (variant === 'dashboard') {
    return (
      <div className="space-y-6" role="status" aria-label="Loading financial overview">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-3 animate-pulse"
            >
              <div className="h-3.5 w-28 bg-slate-200/80 rounded" />
              <div className="h-7 w-36 bg-slate-200 rounded" />
              <div className="h-3 w-40 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-xl p-6 h-80 animate-pulse space-y-4">
            <div className="h-4 w-48 bg-slate-200 rounded" />
            <div className="h-56 w-full bg-slate-100 rounded-lg" />
          </div>
          <div className="bg-white border border-slate-200/90 rounded-xl p-6 h-80 animate-pulse space-y-4">
            <div className="h-4 w-36 bg-slate-200 rounded" />
            <div className="space-y-3 pt-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-8 w-full bg-slate-100 rounded" />
              ))}
            </div>
          </div>
        </div>
        <span className="sr-only">Loading financial overview...</span>
      </div>
    );
  }

  if (variant === 'cards') {
    return (
      <div
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
        role="status"
        aria-label="Loading items"
      >
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-4 animate-pulse"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-36 bg-slate-200 rounded" />
              <div className="h-4 w-20 bg-slate-100 rounded" />
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full" />
            <div className="flex justify-between">
              <div className="h-3 w-24 bg-slate-100 rounded" />
              <div className="h-3 w-24 bg-slate-100 rounded" />
            </div>
          </div>
        ))}
        <span className="sr-only">Loading items...</span>
      </div>
    );
  }

  return (
    <div
      className="bg-white border border-slate-200/90 rounded-xl overflow-hidden"
      role="status"
      aria-label="Loading ledger rows"
    >
      <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70">
        <div className="h-3.5 w-40 bg-slate-200 rounded animate-pulse" />
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="px-5 py-3.5 flex items-center justify-between gap-4 animate-pulse"
          >
            <div className="space-y-2 flex-1">
              <div className="h-3.5 w-48 bg-slate-200 rounded" />
              <div className="h-3 w-32 bg-slate-100 rounded" />
            </div>
            <div className="h-4 w-24 bg-slate-200 rounded" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading ledger rows...</span>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: EmptyStateProps) {
  return (
    <div className="bg-white border border-slate-200/90 rounded-xl px-6 py-12 text-center">
      <div className="mx-auto mb-3.5 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Unable to load view data',
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="bg-white border border-red-200 rounded-xl px-6 py-8 text-center"
    >
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-red-50 text-red-700">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
        {message}
      </p>
      {onRetry && (
        <div className="mt-5">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
