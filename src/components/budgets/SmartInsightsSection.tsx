import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Info,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { requestAiInsightExplanation } from '../../services/aiInsightsClient';
import type {
  AiExplanationPayload,
  AiExplanationResponse,
  SmartInsight,
  SmartInsightMethod,
  SmartInsightSeverity,
} from '../../types/finance';

interface SmartInsightsSectionProps {
  scopeKey: string;
  scopeLabel: string;
  monthLabel: string;
  insights: SmartInsight[];
  aiPayload: AiExplanationPayload;
  canRequestAi: boolean;
  hasAnyData: boolean;
}

const METHOD_LABELS: Record<SmartInsightMethod, string> = {
  deterministic_metric: 'Deterministic metric',
  statistical_forecast: 'Statistical forecast · Estimate only',
  goal_tracking: 'Goal pace tracking',
};

function severityStyles(severity: SmartInsightSeverity): {
  icon: React.ReactNode;
  accentText: string;
  cardBg: string;
} {
  switch (severity) {
    case 'alert':
      return {
        icon: <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />,
        accentText: 'text-rose-700',
        cardBg: 'border-rose-200 bg-rose-50/40',
      };
    case 'warning':
      return {
        icon: <TrendingUp className="h-4 w-4 shrink-0 text-amber-700" />,
        accentText: 'text-amber-800',
        cardBg: 'border-amber-200 bg-amber-50/40',
      };
    case 'positive':
      return {
        icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />,
        accentText: 'text-emerald-800',
        cardBg: 'border-emerald-200 bg-emerald-50/40',
      };
    default:
      return {
        icon: <Info className="h-4 w-4 shrink-0 text-slate-600" />,
        accentText: 'text-slate-700',
        cardBg: 'border-slate-200 bg-white',
      };
  }
}

export function SmartInsightsSection({
  scopeKey,
  scopeLabel,
  monthLabel,
  insights,
  aiPayload,
  canRequestAi,
  hasAnyData,
}: SmartInsightsSectionProps) {
  const [aiResult, setAiResult] = useState<AiExplanationResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Clear previous AI explanation whenever the user switches Personal/Group scope
  useEffect(() => {
    setAiResult(null);
    setAiError(null);
  }, [scopeKey]);

  const handleRequestExplanation = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const response = await requestAiInsightExplanation(aiPayload);
      setAiResult(response);
    } catch (error) {
      setAiError(
        error instanceof Error
          ? error.message
          : 'Unable to generate an AI explanation right now.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-emerald-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Smart Insights & Pace Forecasts
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {scopeLabel} · {monthLabel} · Calculated deterministically from stored
            INR records. Pace projections are linear estimates, never guaranteed
            outcomes.
          </p>
        </div>

        {canRequestAi && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={aiLoading || !hasAnyData}
              onClick={() => void handleRequestExplanation()}
              className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-emerald-600 hover:bg-emerald-50/40 hover:text-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {aiLoading ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-700" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
              )}
              {aiLoading
                ? 'Explaining...'
                : aiResult
                  ? 'Refresh AI explanation'
                  : 'Explain with Gemini AI'}
            </button>
          </div>
        )}
      </div>

      {/* Deterministic & Statistical Insights Grid */}
      {insights.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center">
          <p className="text-sm font-medium text-slate-800">
            No active alerts or anomalies for {scopeLabel} in {monthLabel}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Add monthly budgets, record expenses, or set savings goals to surface
            deterministic spending alerts and pace forecasts here.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {insights.map((insight) => {
            const style = severityStyles(insight.severity);
            return (
              <article
                key={insight.id}
                className={`rounded-lg border p-4 ${style.cardBg}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5">{style.icon}</div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {insight.title}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                        {METHOD_LABELS[insight.method]}
                        {insight.category ? ` · ${insight.category}` : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`tabular-figure shrink-0 text-xs font-semibold ${style.accentText}`}
                  >
                    {insight.metricLabel}
                  </span>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                  {insight.detail}
                </p>
              </article>
            );
          })}
        </div>
      )}

      {/* Privacy Notice for Optional Gemini Explanation */}
      {canRequestAi && !aiResult && !aiError && (
        <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <span>
            Optional AI explanation sends only aggregated INR totals, budget
            statuses, and goal percentages above — never raw transaction
            descriptions, merchant names, or private records.
          </span>
        </div>
      )}

      {/* Honest API Error Display (Never fabricated fallback) */}
      {aiError && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50/70 px-4 py-3 text-xs text-rose-800">
          <p className="font-semibold">AI explanation unavailable</p>
          <p className="mt-0.5">{aiError}</p>
        </div>
      )}

      {/* Clearly Labeled Optional Gemini AI Explanation Card */}
      {aiResult && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 pb-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-800" />
              <span className="text-xs font-semibold text-emerald-950">
                AI-Generated Explanation · Powered by Gemini
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAiResult(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Dismiss
            </button>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-slate-800">
            {aiResult.summary}
          </p>

          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Key takeaways from your numbers
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                {aiResult.keyTakeaways.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-700" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Practical focus areas
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                {aiResult.practicalFocusAreas.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-500" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="mt-3 border-t border-emerald-200/70 pt-2.5 text-[11px] text-slate-600">
            {aiResult.disclaimer}
          </p>
        </div>
      )}
    </section>
  );
}
