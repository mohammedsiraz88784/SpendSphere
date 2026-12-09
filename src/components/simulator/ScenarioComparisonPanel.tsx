import React from 'react';
import { AlertCircle, ArrowRightLeft } from 'lucide-react';
import type { NumberingStyle, SimulationScenario } from '../../types/finance';
import { compareSimulationScenarios } from '../../utils/financialSimulator';
import { formatMinorINR } from '../../utils/money';

interface ScenarioComparisonPanelProps {
  scenarios: readonly SimulationScenario[];
  numberingStyle: NumberingStyle;
  onLoadScenario: (scenario: SimulationScenario) => void;
  onRemoveFromComparison: (scenarioId: string) => void;
}

export function ScenarioComparisonPanel({
  scenarios,
  numberingStyle,
  onLoadScenario,
  onRemoveFromComparison,
}: ScenarioComparisonPanelProps) {
  const comparison = compareSimulationScenarios(scenarios);
  const maxAnnual = Math.max(comparison.highestAnnualSavingsMinor, 1);

  return (
    <section
      aria-label="Scenario comparison matrix"
      className="bg-white border border-slate-200/90 rounded-xl overflow-hidden"
    >
      <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-[#0D6E52] shrink-0" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900">
              Side-by-Side Scenario Comparison
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Comparing {scenarios.length}{' '}
            {scenarios.length === 1 ? 'scenario' : 'scenarios'} · Hypothetical estimates only
          </p>
        </div>

        {scenarios.length >= 2 && !comparison.hasDuplicateCategoryScopeWarning && (
          <div className="text-right">
            <p className="text-[11px] text-slate-500">
              Combined annual impact (distinct categories)
            </p>
            <p className="text-sm font-semibold text-[#0D6E52] tabular-figure">
              {formatMinorINR(
                comparison.combinedAnnualSavingsMinor,
                numberingStyle
              )}
              /yr
            </p>
          </div>
        )}
      </div>

      {comparison.hasDuplicateCategoryScopeWarning && (
        <div className="px-5 sm:px-6 py-2.5 bg-amber-50/70 border-b border-amber-200/70 flex items-start gap-2 text-xs text-amber-900">
          <AlertCircle className="h-3.5 w-3.5 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed">
            Two or more compared scenarios adjust the exact same scope and category.
            Treat them as alternative options rather than adding their savings together.
          </p>
        </div>
      )}

      {scenarios.length < 2 ? (
        <div className="px-6 py-8 text-center text-xs text-slate-500 leading-relaxed">
          Select at least 2 saved scenarios (or include your active draft) to compare
          monthly savings, annual impact, and goal acceleration side by side.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th scope="col" className="py-3 pl-5 pr-3">Scenario</th>
                <th scope="col" className="py-3 px-3 text-right">Baseline / mo</th>
                <th scope="col" className="py-3 px-3 text-right">Cut</th>
                <th scope="col" className="py-3 px-3 text-right">Projected / mo</th>
                <th scope="col" className="py-3 px-3 text-right">Monthly Saved</th>
                <th scope="col" className="py-3 px-3 text-right">Annual Saved</th>
                <th scope="col" className="py-3 px-3">Goal Impact</th>
                <th scope="col" className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {comparison.rows.map(({ scenario, goalImpact, isHighestAnnualSavings }) => {
                const barWidth = Math.max(
                  4,
                  Math.round((scenario.annualSavingsMinor / maxAnnual) * 100)
                );
                const isDraft = scenario.id === '__current_draft__';

                return (
                  <tr
                    key={scenario.id}
                    className={isHighestAnnualSavings ? 'bg-emerald-50/30' : ''}
                  >
                    <td className="py-3.5 pl-5 pr-3 min-w-[200px]">
                      <p className="text-sm font-semibold text-slate-900">
                        {scenario.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {scenario.scopeType === 'group'
                          ? `Group: ${scenario.groupName || 'Shared'}`
                          : 'Personal'}{' '}
                        · {scenario.category}
                        {isHighestAnnualSavings ? (
                          <span className="font-medium text-[#0D6E52]">
                            {' '}
                            · Highest annual savings
                          </span>
                        ) : null}
                      </p>
                      <div className="mt-2 h-1.5 w-36 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isHighestAnnualSavings ? 'bg-[#0D6E52]' : 'bg-[#132238]'
                          }`}
                          style={{ width: `${barWidth}%` }}
                          aria-hidden="true"
                        />
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right text-slate-700 tabular-figure whitespace-nowrap">
                      {formatMinorINR(scenario.baselineMonthlyMinor, numberingStyle)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-[#0D6E52] tabular-figure whitespace-nowrap">
                      -{scenario.reductionPercent}%
                    </td>
                    <td className="py-3.5 px-3 text-right text-slate-700 tabular-figure whitespace-nowrap">
                      {formatMinorINR(scenario.revisedMonthlyMinor, numberingStyle)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-slate-900 tabular-figure whitespace-nowrap">
                      {formatMinorINR(scenario.monthlySavingsMinor, numberingStyle)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-[#0D6E52] tabular-figure whitespace-nowrap">
                      {formatMinorINR(scenario.annualSavingsMinor, numberingStyle)}
                    </td>
                    <td className="py-3.5 px-3 min-w-[180px]">
                      <p className="font-medium text-slate-800 truncate">
                        {scenario.goalTitle}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-figure">
                        {goalImpact.isAlreadyFunded
                          ? 'Goal target already met'
                          : goalImpact.monthsSaved > 0
                          ? `${goalImpact.monthsSaved} mo faster · ${goalImpact.annualCoveragePercent}%/yr of gap`
                          : `${goalImpact.annualCoveragePercent}% of remaining gap/yr`}
                      </p>
                    </td>
                    <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        {!isDraft && (
                          <button
                            type="button"
                            onClick={() => onLoadScenario(scenario)}
                            className="font-medium text-[#0D6E52] hover:underline cursor-pointer"
                          >
                            Load
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveFromComparison(scenario.id)}
                          className="text-slate-500 hover:text-slate-900 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
