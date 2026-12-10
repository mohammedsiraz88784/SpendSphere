import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Calculator,
  Check,
  Info,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Trash2,
  Users,
} from 'lucide-react';
import { useDemoSession } from '../context/DemoSessionContext';
import { subscribeGroupExpenses } from '../firebase/groupService';
import {
  createSimulationScenario,
  deleteSimulationScenario,
  subscribeUserSimulations,
  updateSimulationScenario,
} from '../firebase/simulatorService';
import type {
  AppSettings,
  ExpenseCategory,
  PersonalExpense,
  SharedGroupExpense,
  SimulationBaselineSource,
  SimulationGoalConfig,
  SimulationPeriodPreset,
  SimulationScenario,
  SimulationScopeType,
  UserGroupMembership,
} from '../types/finance';
import {
  HISTORICAL_PERIOD_OPTIONS,
  PRESET_SIMULATION_GOALS,
  calculateFinancialImpact,
  calculateGoalContributionImpact,
  computeAllCategoryBaselines,
  computeCategoryBaselineFromExpenses,
  type SimulationScenarioInput,
} from '../utils/financialSimulator';
import { formatMinorINR, formatMinorToMajorInput, parseMajorToMinor } from '../utils/money';
import { ScenarioComparisonPanel } from '../components/simulator/ScenarioComparisonPanel';
import { SpendingImpactChart } from '../components/simulator/SpendingImpactChart';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/StateFeedback';

interface SimulatorPageProps {
  user: {
    uid: string;
    email: string | null;
  } | null;
  authReady: boolean;
  personalExpenses: PersonalExpense[];
  memberships: UserGroupMembership[];
  settings: AppSettings;
  onSignIn: () => void;
}

const QUICK_REDUCTION_PERCENTS = [10, 15, 20, 25, 30, 50] as const;

export function SimulatorPage({
  user,
  authReady,
  personalExpenses,
  memberships,
  settings,
  onSignIn,
}: SimulatorPageProps) {
  // Core simulation parameters
  const [scopeType, setScopeType] = useState<SimulationScopeType>('personal');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedCategory, setSelectedCategory] =
    useState<ExpenseCategory>('Food Delivery');
  const [periodPreset, setPeriodPreset] =
    useState<SimulationPeriodPreset>('current_month');
  const [reductionPercent, setReductionPercent] = useState<number>(20);

  // Optional custom monthly baseline override
  const [useCustomBaseline, setUseCustomBaseline] = useState<boolean>(false);
  const [customBaselineInput, setCustomBaselineInput] = useState<string>('10000');

  // Goal allocation state (preset or custom)
  const [selectedGoalId, setSelectedGoalId] = useState<string>(
    PRESET_SIMULATION_GOALS[0].id
  );
  const [customGoalTitle, setCustomGoalTitle] = useState<string>(
    'Home Down Payment Fund'
  );
  const [customGoalTargetInput, setCustomGoalTargetInput] =
    useState<string>('300000');
  const [customGoalCurrentInput, setCustomGoalCurrentInput] =
    useState<string>('50000');
  const [customGoalMonthlyInput, setCustomGoalMonthlyInput] =
    useState<string>('10000');

  // Group shared expenses subscription when modeling a group
  const [groupExpenses, setGroupExpenses] = useState<SharedGroupExpense[]>([]);
  const [groupExpensesLoading, setGroupExpensesLoading] = useState<boolean>(false);
  const [groupExpensesError, setGroupExpensesError] = useState<string | null>(null);

  // Saved scenarios (Firestore when signed in; pure in-memory session preview when signed out)
  const [savedScenarios, setSavedScenarios] = useState<SimulationScenario[]>([]);
  const [sessionPreviewScenarios, setSessionPreviewScenarios] = useState<
    SimulationScenario[]
  >([]);
  const [scenariosLoading, setScenariosLoading] = useState<boolean>(false);
  const [scenariosError, setScenariosError] = useState<string | null>(null);

  // Scenario save form & comparison selection
  const [editingScenarioId, setEditingScenarioId] = useState<string | null>(null);
  const [scenarioName, setScenarioName] = useState<string>('');
  const [scenarioNotes, setScenarioNotes] = useState<string>('');
  const [saveBusy, setSaveBusy] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [comparedIds, setComparedIds] = useState<string[]>([]);
  const [includeDraftInComparison, setIncludeDraftInComparison] =
    useState<boolean>(true);

  const demo = useDemoSession();
  const uid = user?.uid ?? null;

  // Keep selectedGroupId valid if memberships change
  useEffect(() => {
    if (memberships.length === 0) {
      if (scopeType === 'group') {
        setScopeType('personal');
      }
      setSelectedGroupId('');
      return;
    }
    if (
      !selectedGroupId ||
      !memberships.some((m) => m.groupId === selectedGroupId)
    ) {
      setSelectedGroupId(memberships[0].groupId);
    }
  }, [memberships, selectedGroupId, scopeType]);

  // Subscribe to authorized group expenses ONLY when simulating a group
  useEffect(() => {
    if (!uid || scopeType !== 'group' || !selectedGroupId) {
      setGroupExpenses([]);
      setGroupExpensesLoading(false);
      setGroupExpensesError(null);
      return;
    }

    if (demo.isDemoActive && demo.workspace) {
      setGroupExpenses(demo.workspace.groupExpensesByGroup[selectedGroupId] ?? []);
      setGroupExpensesLoading(false);
      setGroupExpensesError(demo.demoError);
      return;
    }

    setGroupExpensesLoading(true);
    setGroupExpensesError(null);

    const unsubscribe = subscribeGroupExpenses(
      selectedGroupId,
      (list) => {
        setGroupExpenses(list);
        setGroupExpensesLoading(false);
      },
      (err) => {
        setGroupExpensesError(err.message);
        setGroupExpensesLoading(false);
      }
    );

    return () => unsubscribe();
  }, [uid, scopeType, selectedGroupId, demo.isDemoActive, demo.workspace, demo.demoError]);

  // Subscribe to owner-isolated saved scenarios in Firestore when authenticated
  useEffect(() => {
    if (!authReady || !uid) {
      setSavedScenarios([]);
      setScenariosLoading(false);
      setScenariosError(null);
      return;
    }

    if (demo.isDemoActive && demo.workspace) {
      setSavedScenarios(demo.workspace.simulations);
      setScenariosLoading(false);
      setScenariosError(demo.demoError);
      return;
    }

    setScenariosLoading(true);
    setScenariosError(null);

    const unsubscribe = subscribeUserSimulations(
      uid,
      (list) => {
        setSavedScenarios(list);
        setScenariosLoading(false);
      },
      (err) => {
        setScenariosError(err.message);
        setScenariosLoading(false);
      }
    );

    return () => unsubscribe();
  }, [authReady, uid, demo.isDemoActive, demo.workspace, demo.demoError]);

  const activeGroupMembership = useMemo(
    () => memberships.find((m) => m.groupId === selectedGroupId) ?? null,
    [memberships, selectedGroupId]
  );

  const activeExpenses = useMemo(
    () => (scopeType === 'group' ? groupExpenses : personalExpenses),
    [scopeType, groupExpenses, personalExpenses]
  );

  // Compute baselines for all categories in the active scope + historical period
  const allCategoryBaselines = useMemo(
    () =>
      computeAllCategoryBaselines({
        expenses: activeExpenses,
        scopeType,
        groupId: scopeType === 'group' ? selectedGroupId : undefined,
        periodPreset,
      }),
    [activeExpenses, scopeType, selectedGroupId, periodPreset]
  );

  const categoryBaseline = useMemo(
    () =>
      allCategoryBaselines.find((b) => b.category === selectedCategory) ??
      computeCategoryBaselineFromExpenses({
        expenses: activeExpenses,
        scopeType,
        groupId: scopeType === 'group' ? selectedGroupId : undefined,
        category: selectedCategory,
        periodPreset,
      }),
    [
      allCategoryBaselines,
      selectedCategory,
      activeExpenses,
      scopeType,
      selectedGroupId,
      periodPreset,
    ]
  );

  // Resolve effective baseline (custom override vs actual history vs illustrative fallback)
  const parsedCustomBaseline = useMemo(() => {
    if (!useCustomBaseline) return null;
    const parsed = parseMajorToMinor(customBaselineInput);
    return parsed.ok ? parsed.amountMinor : null;
  }, [useCustomBaseline, customBaselineInput]);

  const baselineSource: SimulationBaselineSource =
    useCustomBaseline && parsedCustomBaseline !== null
      ? 'custom_input'
      : categoryBaseline.baselineSource;

  const effectiveBaselineMinor =
    useCustomBaseline && parsedCustomBaseline !== null
      ? parsedCustomBaseline
      : categoryBaseline.effectiveBaselineMinor;

  // Deterministic core financial impact calculation (exact integer paise)
  const impact = useMemo(
    () => calculateFinancialImpact(effectiveBaselineMinor, reductionPercent),
    [effectiveBaselineMinor, reductionPercent]
  );

  // Resolve selected financial goal (preset or custom)
  const activeGoal: SimulationGoalConfig = useMemo(() => {
    if (selectedGoalId !== 'custom') {
      return (
        PRESET_SIMULATION_GOALS.find((g) => g.id === selectedGoalId) ??
        PRESET_SIMULATION_GOALS[0]
      );
    }
    const targetParsed = parseMajorToMinor(customGoalTargetInput);
    const currentParsed = parseMajorToMinor(customGoalCurrentInput);
    const monthlyParsed = parseMajorToMinor(customGoalMonthlyInput);
    return {
      id: 'custom',
      title: customGoalTitle.trim() || 'Custom Savings Goal',
      targetMinor: targetParsed.ok ? targetParsed.amountMinor : 10_000_000,
      currentMinor:
        customGoalCurrentInput.trim() === '0'
          ? 0
          : currentParsed.ok
          ? currentParsed.amountMinor
          : 0,
      monthlyContributionMinor:
        customGoalMonthlyInput.trim() === '0'
          ? 0
          : monthlyParsed.ok
          ? monthlyParsed.amountMinor
          : 0,
    };
  }, [
    selectedGoalId,
    customGoalTitle,
    customGoalTargetInput,
    customGoalCurrentInput,
    customGoalMonthlyInput,
  ]);

  const goalImpact = useMemo(
    () => calculateGoalContributionImpact(impact.monthlySavingsMinor, activeGoal),
    [impact.monthlySavingsMinor, activeGoal]
  );

  const visibleScenarios = uid ? savedScenarios : sessionPreviewScenarios;

  // Keep comparedIds pruned to valid scenario IDs and auto-select up to 3 scenarios when list grows
  useEffect(() => {
    setComparedIds((prev) => {
      const validIds = new Set(visibleScenarios.map((s) => s.id));
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length > 0 || visibleScenarios.length === 0) return kept;
      return visibleScenarios.slice(0, Math.min(3, visibleScenarios.length)).map((s) => s.id);
    });
  }, [visibleScenarios]);

  const suggestedScenarioName = `${selectedCategory} -${reductionPercent}%${
    scopeType === 'group' && activeGroupMembership
      ? ` (${activeGroupMembership.groupName})`
      : ''
  }`.slice(0, 80);

  // Build synthetic draft object for side-by-side comparison with saved scenarios
  const currentDraftAsScenario: SimulationScenario = useMemo(
    () => ({
      id: '__current_draft__',
      ownerId: uid ?? 'preview',
      name: `${scenarioName.trim() || suggestedScenarioName} (Active Draft)`,
      scopeType,
      groupId: scopeType === 'group' ? selectedGroupId : '',
      groupName:
        scopeType === 'group' ? activeGroupMembership?.groupName ?? '' : '',
      category: selectedCategory,
      periodPreset,
      baselineSource,
      baselineMonthlyMinor: impact.baselineMonthlyMinor,
      reductionPercent: impact.reductionPercent,
      monthlySavingsMinor: impact.monthlySavingsMinor,
      annualSavingsMinor: impact.annualSavingsMinor,
      revisedMonthlyMinor: impact.revisedMonthlyMinor,
      currencyCode: 'INR',
      goalId: activeGoal.id,
      goalTitle: activeGoal.title,
      goalTargetMinor: activeGoal.targetMinor,
      goalCurrentMinor: activeGoal.currentMinor,
      goalMonthlyContributionMinor: activeGoal.monthlyContributionMinor,
      notes: scenarioNotes.trim() || undefined,
      createdAt: null,
      updatedAt: null,
    }),
    [
      uid,
      scenarioName,
      suggestedScenarioName,
      scopeType,
      selectedGroupId,
      activeGroupMembership,
      selectedCategory,
      periodPreset,
      baselineSource,
      impact,
      activeGoal,
      scenarioNotes,
    ]
  );

  const scenariosForComparison = useMemo(() => {
    const selectedSaved = visibleScenarios.filter((s) =>
      comparedIds.includes(s.id)
    );
    if (includeDraftInComparison && impact.reductionPercent > 0) {
      return [currentDraftAsScenario, ...selectedSaved];
    }
    return selectedSaved;
  }, [
    visibleScenarios,
    comparedIds,
    includeDraftInComparison,
    currentDraftAsScenario,
    impact.reductionPercent,
  ]);

  const handleScopeChange = (nextScope: SimulationScopeType) => {
    setScopeType(nextScope);
    setUseCustomBaseline(false);
    setEditingScenarioId(null);
    setSaveFeedback(null);
  };

  const handleCategoryChange = (nextCategory: ExpenseCategory) => {
    setSelectedCategory(nextCategory);
    setUseCustomBaseline(false);
    setEditingScenarioId(null);
    setSaveFeedback(null);
  };

  const handlePeriodChange = (nextPeriod: SimulationPeriodPreset) => {
    setPeriodPreset(nextPeriod);
    setUseCustomBaseline(false);
    setSaveFeedback(null);
  };

  const handleReset = () => {
    setScopeType('personal');
    setSelectedCategory('Food Delivery');
    setPeriodPreset('current_month');
    setReductionPercent(20);
    setUseCustomBaseline(false);
    setCustomBaselineInput('10000');
    setSelectedGoalId(PRESET_SIMULATION_GOALS[0].id);
    setEditingScenarioId(null);
    setScenarioName('');
    setScenarioNotes('');
    setSaveFeedback(null);
    setSaveError(null);
  };

  const handleSaveScenario = async (asNew: boolean) => {
    setSaveError(null);
    setSaveFeedback(null);

    if (reductionPercent < 1) {
      setSaveError('Choose a hypothetical reduction of at least 1% before saving.');
      return;
    }

    const input: SimulationScenarioInput = {
      name: (scenarioName.trim() || suggestedScenarioName).slice(0, 80),
      scopeType,
      groupId: scopeType === 'group' ? selectedGroupId : '',
      groupName:
        scopeType === 'group' ? activeGroupMembership?.groupName ?? '' : '',
      category: selectedCategory,
      periodPreset,
      baselineSource,
      baselineMonthlyMinor: effectiveBaselineMinor,
      reductionPercent,
      goal: activeGoal,
      notes: scenarioNotes.trim(),
    };

    if (!uid) {
      // Signed-out session preview only (never written to localStorage or real expenses)
      const nowIso = new Date().toISOString();
      const previewScenario: SimulationScenario = {
        id: `preview-${Date.now()}`,
        ownerId: 'preview',
        name: input.name,
        scopeType: input.scopeType,
        groupId: input.groupId,
        groupName: input.groupName,
        category: input.category,
        periodPreset: input.periodPreset,
        baselineSource: input.baselineSource,
        baselineMonthlyMinor: impact.baselineMonthlyMinor,
        reductionPercent: impact.reductionPercent,
        monthlySavingsMinor: impact.monthlySavingsMinor,
        annualSavingsMinor: impact.annualSavingsMinor,
        revisedMonthlyMinor: impact.revisedMonthlyMinor,
        currencyCode: 'INR',
        goalId: activeGoal.id,
        goalTitle: activeGoal.title,
        goalTargetMinor: activeGoal.targetMinor,
        goalCurrentMinor: activeGoal.currentMinor,
        goalMonthlyContributionMinor: activeGoal.monthlyContributionMinor,
        notes: input.notes || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setSessionPreviewScenarios((prev) => [previewScenario, ...prev]);
      setComparedIds((prev) =>
        prev.includes(previewScenario.id) ? prev : [previewScenario.id, ...prev]
      );
      setScenarioName('');
      setScenarioNotes('');
      setSaveFeedback(
        'Added to temporary session preview. Sign in to save scenarios permanently to your account.'
      );
      return;
    }

    if (demo.isDemoActive) {
      try {
        const savedId = demo.saveDemoSimulation(
          input,
          !asNew && editingScenarioId ? editingScenarioId : undefined
        );
        setEditingScenarioId(savedId);
        setComparedIds((prev) => (prev.includes(savedId) ? prev : [savedId, ...prev]));
        setScenarioName(input.name);
        setSaveFeedback(
          !asNew && editingScenarioId
            ? 'Updated saved scenario in this local demo session.'
            : 'Scenario saved to this local demo session (no database writes).'
        );
      } catch (error) {
        setSaveError(
          error instanceof Error ? error.message : 'Unable to save demo scenario.'
        );
      }
      return;
    }

    setSaveBusy(true);
    try {
      if (!asNew && editingScenarioId) {
        await updateSimulationScenario(uid, editingScenarioId, input);
        setSaveFeedback('Updated saved scenario in Firestore.');
      } else {
        const newId = await createSimulationScenario(uid, input);
        setEditingScenarioId(newId);
        setComparedIds((prev) => (prev.includes(newId) ? prev : [newId, ...prev]));
        setSaveFeedback('Scenario saved to your personal simulations library.');
      }
      setScenarioName(input.name);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Unable to save scenario.'
      );
    } finally {
      setSaveBusy(false);
    }
  };

  const handleLoadScenario = (scenario: SimulationScenario) => {
    setScopeType(scenario.scopeType);
    if (scenario.scopeType === 'group' && scenario.groupId) {
      setSelectedGroupId(scenario.groupId);
    }
    setSelectedCategory(scenario.category);
    setPeriodPreset(scenario.periodPreset);
    setReductionPercent(scenario.reductionPercent);

    if (scenario.baselineSource === 'custom_input') {
      setUseCustomBaseline(true);
      setCustomBaselineInput(formatMinorToMajorInput(scenario.baselineMonthlyMinor));
    } else {
      setUseCustomBaseline(false);
    }

    const matchesPresetGoal = PRESET_SIMULATION_GOALS.some(
      (g) => g.id === scenario.goalId
    );
    if (matchesPresetGoal) {
      setSelectedGoalId(scenario.goalId);
    } else {
      setSelectedGoalId('custom');
      setCustomGoalTitle(scenario.goalTitle);
      setCustomGoalTargetInput(formatMinorToMajorInput(scenario.goalTargetMinor));
      setCustomGoalCurrentInput(formatMinorToMajorInput(scenario.goalCurrentMinor));
      setCustomGoalMonthlyInput(
        formatMinorToMajorInput(scenario.goalMonthlyContributionMinor)
      );
    }

    setEditingScenarioId(uid ? scenario.id : null);
    setScenarioName(scenario.name);
    setScenarioNotes(scenario.notes ?? '');
    setSaveFeedback(`Loaded "${scenario.name}" into the simulator workbench.`);
    setSaveError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteScenario = async (scenarioId: string) => {
    setSaveError(null);
    if (!uid) {
      setSessionPreviewScenarios((prev) => prev.filter((s) => s.id !== scenarioId));
      setComparedIds((prev) => prev.filter((id) => id !== scenarioId));
      setConfirmDeleteId(null);
      return;
    }

    if (demo.isDemoActive) {
      demo.deleteDemoSimulation(scenarioId);
      if (editingScenarioId === scenarioId) {
        setEditingScenarioId(null);
      }
      setComparedIds((prev) => prev.filter((id) => id !== scenarioId));
      setConfirmDeleteId(null);
      return;
    }

    try {
      await deleteSimulationScenario(uid, scenarioId);
      if (editingScenarioId === scenarioId) {
        setEditingScenarioId(null);
      }
      setComparedIds((prev) => prev.filter((id) => id !== scenarioId));
      setConfirmDeleteId(null);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Unable to delete scenario.'
      );
    }
  };

  const toggleComparedScenario = (scenarioId: string) => {
    setComparedIds((prev) =>
      prev.includes(scenarioId)
        ? prev.filter((id) => id !== scenarioId)
        : [...prev, scenarioId]
    );
  };

  const baselineSourceLabel =
    baselineSource === 'actual_history'
      ? 'Actual recorded history'
      : baselineSource === 'custom_input'
      ? 'Custom hypothetical baseline'
      : 'Illustrative estimate';

  return (
    <div className="space-y-7">
      <PageHeader
        title="Financial Impact Simulator"
        subtitle="Model hypothetical spending reductions using deterministic integer-paise arithmetic, allocate projected savings to goals, and compare saved scenarios."
        actions={
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Simulator</span>
          </button>
        }
      />

      {/* Unmistakable Simulation vs Real Transactions Boundary Banner */}
      <section
        aria-label="Simulation mode notice"
        className="bg-slate-50 border border-dashed border-slate-300 rounded-xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
          <Info
            className="h-4 w-4 text-[#0D6E52] mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <p>
            <span className="font-semibold text-slate-900">
              Hypothetical Simulation Mode · Not Real Transactions.
            </span>{' '}
            Adjusting sliders or saving scenarios never creates, edits, or deletes
            actual personal or group expenses. All figures are deterministic
            mathematical projections, not guaranteed savings.
          </p>
        </div>

        {!uid && authReady && (
          <button
            type="button"
            onClick={onSignIn}
            className="px-3 py-1.5 text-xs font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
          >
            Sign In for Live Data
          </button>
        )}
      </section>

      {/* Main Split Modeling Workbench */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Controls, Baseline Analysis, Visual Comparison & Goal Allocation */}
        <div className="lg:col-span-7 space-y-6">
          {/* Card 1: Scope, Historical Period, Category & Baseline */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  1. Choose Scope, Period & Category
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Select personal spending or an authorized shared group to establish a
                  monthly baseline
                </p>
              </div>
              <SlidersHorizontal
                className="h-4 w-4 text-slate-400 shrink-0 mt-1"
                aria-hidden="true"
              />
            </div>

            {/* Scope Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Expense Scope
                </span>
                <div
                  role="group"
                  aria-label="Simulation expense scope"
                  className="inline-flex w-full p-1 bg-slate-100 rounded-lg"
                >
                  <button
                    type="button"
                    aria-pressed={scopeType === 'personal'}
                    onClick={() => handleScopeChange('personal')}
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      scopeType === 'personal'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Personal
                  </button>
                  <button
                    type="button"
                    aria-pressed={scopeType === 'group'}
                    disabled={!uid || memberships.length === 0}
                    onClick={() => handleScopeChange('group')}
                    title={
                      !uid
                        ? 'Sign in to simulate group shared expenses'
                        : memberships.length === 0
                        ? 'Create or join a group in Family Hub first'
                        : 'Simulate shared group expenses'
                    }
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      scopeType === 'group'
                        ? 'bg-white text-slate-900 shadow-xs cursor-pointer'
                        : !uid || memberships.length === 0
                        ? 'text-slate-400 cursor-not-allowed'
                        : 'text-slate-600 hover:text-slate-900 cursor-pointer'
                    }`}
                  >
                    Shared Group
                  </button>
                </div>
              </div>

              {/* Historical Period Selector */}
              <div>
                <label
                  htmlFor="sim-period-select"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Historical Period for Baseline
                </label>
                <select
                  id="sim-period-select"
                  value={periodPreset}
                  onChange={(e) =>
                    handlePeriodChange(e.target.value as SimulationPeriodPreset)
                  }
                  className="w-full h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:border-[#0D6E52] focus:outline-none"
                >
                  {HISTORICAL_PERIOD_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Group Picker when Group Scope is Active */}
            {scopeType === 'group' && memberships.length > 0 && (
              <div>
                <label
                  htmlFor="sim-group-select"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Select Authorized Group
                </label>
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                  <select
                    id="sim-group-select"
                    value={selectedGroupId}
                    onChange={(e) => {
                      setSelectedGroupId(e.target.value);
                      setUseCustomBaseline(false);
                    }}
                    className="w-full h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:border-[#0D6E52] focus:outline-none"
                  >
                    {memberships.map((m) => (
                      <option key={m.groupId} value={m.groupId}>
                        {m.groupName} ({m.groupKind})
                      </option>
                    ))}
                  </select>
                </div>
                {groupExpensesLoading && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Loading shared expenses for this group…
                  </p>
                )}
                {groupExpensesError && (
                  <p role="alert" className="mt-1 text-[11px] text-red-700">
                    {groupExpensesError}
                  </p>
                )}
              </div>
            )}

            {/* Category Selector */}
            <div>
              <label
                htmlFor="sim-category-select"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Spending Category
              </label>
              <select
                id="sim-category-select"
                value={selectedCategory}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as ExpenseCategory)
                }
                className="w-full h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52] focus:outline-none"
              >
                {allCategoryBaselines.map((item) => (
                  <option key={item.category} value={item.category}>
                    {item.category} —{' '}
                    {item.isIllustrativeFallback
                      ? `${formatMinorINR(
                          item.illustrativeFallbackMinor,
                          settings.numberingStyle
                        )}/mo (Illustrative estimate)`
                      : `${formatMinorINR(
                          item.historicalMonthlyAverageMinor,
                          settings.numberingStyle
                        )}/mo (${item.expenseCount} ${
                          item.expenseCount === 1 ? 'entry' : 'entries'
                        })`}
                  </option>
                ))}
              </select>
            </div>

            {/* Baseline Provenance & Insufficient Historical Data Notice + Custom Override */}
            <div
              className={`rounded-lg border px-4 py-3.5 space-y-3 ${
                categoryBaseline.isIllustrativeFallback ||
                !categoryBaseline.hasSufficientData
                  ? 'bg-amber-50/70 border-amber-200/80'
                  : 'bg-slate-50/80 border-slate-200/80'
              }`}
            >
              <div className="flex items-start gap-2.5 text-xs">
                {categoryBaseline.isIllustrativeFallback ||
                !categoryBaseline.hasSufficientData ? (
                  <AlertCircle
                    className="h-4 w-4 text-amber-700 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Check
                    className="h-4 w-4 text-emerald-700 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold text-slate-900">
                    Baseline source: {baselineSourceLabel} ·{' '}
                    <span className="tabular-figure">
                      {formatMinorINR(
                        effectiveBaselineMinor,
                        settings.numberingStyle
                      )}
                      /mo
                    </span>
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    {useCustomBaseline
                      ? 'Using your custom monthly amount for what-if exploration. Switch back anytime to derive from recorded history.'
                      : categoryBaseline.sufficiencyMessage}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useCustomBaseline}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setUseCustomBaseline(next);
                      if (next) {
                        setCustomBaselineInput(
                          formatMinorToMajorInput(categoryBaseline.effectiveBaselineMinor)
                        );
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-[#0D6E52] focus:ring-[#0D6E52]"
                  />
                  <span>Override with custom monthly baseline (₹)</span>
                </label>

                {useCustomBaseline && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="sim-custom-baseline" className="sr-only">
                      Custom monthly baseline in rupees
                    </label>
                    <input
                      id="sim-custom-baseline"
                      type="text"
                      inputMode="decimal"
                      value={customBaselineInput}
                      onChange={(e) => setCustomBaselineInput(e.target.value)}
                      placeholder="10000"
                      className="w-32 h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-900 tabular-figure focus:border-[#0D6E52] focus:outline-none"
                    />
                    {parsedCustomBaseline === null && (
                      <span className="text-[11px] font-medium text-red-700">
                        Enter a positive ₹ amount
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Card 2: Reduction Percentage Slider + Current vs Projected Visualization */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <label
                    htmlFor="sim-reduction-slider"
                    className="text-base font-semibold text-slate-900"
                  >
                    2. Hypothetical Spending Reduction
                  </label>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Drag the slider or enter a percentage to reduce{' '}
                    <span className="font-medium text-slate-700">
                      {selectedCategory}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="sim-reduction-number" className="sr-only">
                    Reduction percentage
                  </label>
                  <input
                    id="sim-reduction-number"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={reductionPercent}
                    onChange={(e) => {
                      const val = Number.parseInt(e.target.value, 10);
                      setReductionPercent(
                        Number.isNaN(val) ? 0 : Math.min(100, Math.max(0, val))
                      );
                    }}
                    className="w-20 h-9 px-2.5 text-right text-sm font-semibold text-[#0D6E52] bg-white border border-slate-300 rounded-lg tabular-figure focus:border-[#0D6E52] focus:outline-none"
                  />
                  <span className="text-sm font-semibold text-slate-700">%</span>
                </div>
              </div>

              <input
                id="sim-reduction-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={reductionPercent}
                onChange={(e) => setReductionPercent(Number(e.target.value))}
                aria-valuetext={`${reductionPercent}% reduction, estimated monthly savings ${formatMinorINR(
                  impact.monthlySavingsMinor,
                  settings.numberingStyle
                )}`}
                className="spend-slider w-full"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 mr-1">Presets:</span>
                  {QUICK_REDUCTION_PERCENTS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setReductionPercent(pct)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors tabular-figure cursor-pointer ${
                        reductionPercent === pct
                          ? 'bg-[#132238] text-white border-[#132238]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      -{pct}%
                    </button>
                  ))}
                </div>
                <span className="text-xs text-slate-500 tabular-figure">
                  0% – 100%
                </span>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-100">
              <SpendingImpactChart
                category={selectedCategory}
                impact={impact}
                numberingStyle={settings.numberingStyle}
              />
            </div>
          </div>

          {/* Card 3: Savings Goal Allocation */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  3. Allocate Hypothetical Savings to a Goal
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  See how redirecting potential monthly savings could contribute toward
                  a household or personal goal
                </p>
              </div>
              <Target
                className="h-4 w-4 text-slate-400 shrink-0 mt-1"
                aria-hidden="true"
              />
            </div>

            <div>
              <label
                htmlFor="sim-goal-select"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Target Financial Goal
              </label>
              <select
                id="sim-goal-select"
                value={selectedGoalId}
                onChange={(e) => setSelectedGoalId(e.target.value)}
                className="w-full h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:border-[#0D6E52] focus:outline-none"
              >
                {PRESET_SIMULATION_GOALS.map((goal) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.title} (Target{' '}
                    {formatMinorINR(goal.targetMinor, settings.numberingStyle)})
                  </option>
                ))}
                <option value="custom">Custom Savings Goal…</option>
              </select>
            </div>

            {selectedGoalId === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="sim-custom-goal-title"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Goal Name
                  </label>
                  <input
                    id="sim-custom-goal-title"
                    type="text"
                    maxLength={80}
                    value={customGoalTitle}
                    onChange={(e) => setCustomGoalTitle(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sim-custom-goal-target"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Target Amount (₹)
                  </label>
                  <input
                    id="sim-custom-goal-target"
                    type="text"
                    inputMode="decimal"
                    value={customGoalTargetInput}
                    onChange={(e) => setCustomGoalTargetInput(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 tabular-figure focus:border-[#0D6E52] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sim-custom-goal-current"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Already Saved (₹)
                  </label>
                  <input
                    id="sim-custom-goal-current"
                    type="text"
                    inputMode="decimal"
                    value={customGoalCurrentInput}
                    onChange={(e) => setCustomGoalCurrentInput(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 tabular-figure focus:border-[#0D6E52] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="sim-custom-goal-monthly"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Existing Monthly Contribution (₹)
                  </label>
                  <input
                    id="sim-custom-goal-monthly"
                    type="text"
                    inputMode="decimal"
                    value={customGoalMonthlyInput}
                    onChange={(e) => setCustomGoalMonthlyInput(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 tabular-figure focus:border-[#0D6E52] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Goal Impact Summary Grid */}
            <div className="rounded-lg bg-slate-50/80 border border-slate-200/80 p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div>
                  <p className="text-[11px] text-slate-500">Remaining Goal Gap</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-figure">
                    {formatMinorINR(
                      goalImpact.remainingMinor,
                      settings.numberingStyle
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">12-Month Contribution</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0D6E52] tabular-figure">
                    {formatMinorINR(
                      goalImpact.annualContributionMinor,
                      settings.numberingStyle
                    )}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      ({goalImpact.annualCoveragePercent}%)
                    </span>
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-[11px] text-slate-500">Projected Timeline</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-figure">
                    {goalImpact.isAlreadyFunded
                      ? 'Target met'
                      : goalImpact.monthsWithSimulation !== null
                      ? `${goalImpact.monthsWithSimulation} months`
                      : '—'}
                  </p>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-200/70 text-xs text-slate-600 leading-relaxed">
                {goalImpact.isAlreadyFunded ? (
                  <p>
                    This goal&apos;s current saved amount already meets or exceeds its
                    target.
                  </p>
                ) : impact.monthlySavingsMinor === 0 ? (
                  <p>
                    Increase the reduction slider above 0% to calculate potential goal
                    acceleration.
                  </p>
                ) : goalImpact.monthsWithoutSimulation !== null &&
                  goalImpact.monthsWithSimulation !== null ? (
                  <p>
                    Adding{' '}
                    <strong className="font-semibold text-slate-900 tabular-figure">
                      {formatMinorINR(
                        impact.monthlySavingsMinor,
                        settings.numberingStyle
                      )}
                      /mo
                    </strong>{' '}
                    to your existing{' '}
                    <span className="tabular-figure">
                      {formatMinorINR(
                        activeGoal.monthlyContributionMinor,
                        settings.numberingStyle
                      )}
                      /mo
                    </span>{' '}
                    could reach{' '}
                    <span className="font-medium text-slate-900">
                      {activeGoal.title}
                    </span>{' '}
                    in{' '}
                    <strong className="font-semibold text-[#0D6E52] tabular-figure">
                      {goalImpact.monthsWithSimulation} months
                    </strong>{' '}
                    instead of{' '}
                    <span className="tabular-figure">
                      {goalImpact.monthsWithoutSimulation} months
                    </span>
                    {goalImpact.monthsSaved > 0
                      ? ` (${goalImpact.monthsSaved} ${
                          goalImpact.monthsSaved === 1 ? 'month' : 'months'
                        } earlier)`
                      : ''}
                    .
                  </p>
                ) : (
                  <p>
                    Allocating{' '}
                    <strong className="font-semibold text-slate-900 tabular-figure">
                      {formatMinorINR(
                        impact.monthlySavingsMinor,
                        settings.numberingStyle
                      )}
                      /mo
                    </strong>{' '}
                    alone would fund the remaining{' '}
                    <span className="tabular-figure">
                      {formatMinorINR(
                        goalImpact.remainingMinor,
                        settings.numberingStyle
                      )}
                    </span>{' '}
                    in{' '}
                    <strong className="font-semibold text-[#0D6E52] tabular-figure">
                      {goalImpact.monthsFromSavingsAlone} months
                    </strong>
                    .
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Institutional Dark-Slate Deterministic Impact Ledger & Save Form */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-5">
          <div className="bg-[#132238] text-white rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-white/10">
              <div>
                <p className="text-xs font-medium text-emerald-300">
                  Hypothetical Projection · {baselineSourceLabel}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-white">
                  {selectedCategory} Impact Summary
                </h2>
              </div>
              <Calculator
                className="h-5 w-5 text-emerald-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
              <div>
                <p className="text-xs text-slate-300">Current Monthly Spend</p>
                <p className="mt-1 text-xl font-semibold text-white tabular-figure">
                  {formatMinorINR(
                    impact.baselineMonthlyMinor,
                    settings.numberingStyle
                  )}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {categoryBaseline.periodWindow.shortLabel}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-300">Revised Projected Spend</p>
                <p className="mt-1 text-xl font-semibold text-slate-100 tabular-figure">
                  {formatMinorINR(
                    impact.revisedMonthlyMinor,
                    settings.numberingStyle
                  )}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400 tabular-figure">
                  -{impact.reductionPercent}% adjustment
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-300">Estimated Monthly Savings</p>
                <p className="mt-1 text-2xl sm:text-[26px] font-semibold tracking-tight text-emerald-300 tabular-figure">
                  {formatMinorINR(
                    impact.monthlySavingsMinor,
                    settings.numberingStyle
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-300">Estimated Annual Savings</p>
                <p className="mt-1 text-2xl sm:text-[26px] font-semibold tracking-tight text-white tabular-figure">
                  {formatMinorINR(
                    impact.annualSavingsMinor,
                    settings.numberingStyle
                  )}
                </p>
              </div>
            </div>

            {/* Transparent Formula Verification */}
            <div className="rounded-lg bg-white/6 border border-white/10 p-4 space-y-2 text-xs">
              <p className="font-medium text-emerald-200">
                Transparent Calculation Proof (Exact Paise)
              </p>
              <p className="text-slate-200 tabular-figure">
                Monthly Savings ={' '}
                {formatMinorINR(
                  impact.baselineMonthlyMinor,
                  settings.numberingStyle
                )}{' '}
                × {impact.reductionPercent}% ={' '}
                <strong className="text-emerald-300">
                  {formatMinorINR(
                    impact.monthlySavingsMinor,
                    settings.numberingStyle
                  )}
                </strong>
              </p>
              <p className="text-slate-200 tabular-figure">
                Revised Spend ={' '}
                {formatMinorINR(
                  impact.baselineMonthlyMinor,
                  settings.numberingStyle
                )}{' '}
                −{' '}
                {formatMinorINR(
                  impact.monthlySavingsMinor,
                  settings.numberingStyle
                )}{' '}
                ={' '}
                <strong className="text-white">
                  {formatMinorINR(
                    impact.revisedMonthlyMinor,
                    settings.numberingStyle
                  )}
                </strong>
              </p>
              <p className="text-slate-200 tabular-figure">
                Annual Savings ={' '}
                {formatMinorINR(
                  impact.monthlySavingsMinor,
                  settings.numberingStyle
                )}{' '}
                × 12 ={' '}
                <strong className="text-white">
                  {formatMinorINR(
                    impact.annualSavingsMinor,
                    settings.numberingStyle
                  )}
                </strong>
              </p>
              <p className="pt-1.5 border-t border-white/10 text-[11px] text-slate-400 leading-relaxed">
                Rounded half-up to the nearest paise so Revised Spend + Monthly
                Savings always equals Current Spend exactly. Hypothetical estimate
                only—actual savings depend on future spending behavior.
              </p>
            </div>
          </div>

          {/* Save Scenario Card */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Save This Scenario
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {uid
                    ? 'Saved privately to your simulations library for side-by-side comparison'
                    : 'Save to this session preview, or sign in to persist in Firestore'}
                </p>
              </div>
              <BookmarkPlus
                className="h-4 w-4 text-slate-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="sim-scenario-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Scenario Name
                </label>
                <input
                  id="sim-scenario-name"
                  type="text"
                  maxLength={80}
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder={suggestedScenarioName}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sim-scenario-notes"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Assumption Note (Optional)
                </label>
                <input
                  id="sim-scenario-notes"
                  type="text"
                  maxLength={200}
                  value={scenarioNotes}
                  onChange={(e) => setScenarioNotes(e.target.value)}
                  placeholder="e.g., Cook dinner on weekdays instead of ordering in"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52] focus:outline-none"
                />
              </div>
            </div>

            {saveError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {saveError}
              </p>
            )}
            {saveFeedback && (
              <p role="status" className="text-xs font-medium text-emerald-700">
                {saveFeedback}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saveBusy}
                onClick={() => void handleSaveScenario(true)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {saveBusy
                    ? 'Saving…'
                    : uid
                    ? 'Save New Scenario'
                    : 'Add to Session Comparison'}
                </span>
              </button>

              {uid && editingScenarioId && (
                <button
                  type="button"
                  disabled={saveBusy}
                  onClick={() => void handleSaveScenario(false)}
                  className="h-9 px-3.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Update Loaded
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Saved Scenarios Library & Multi-Scenario Comparison */}
      <section aria-label="Saved scenarios library" className="space-y-5">
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Saved Simulation Scenarios
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {uid
                  ? 'Stored privately under your account · Check scenarios below to compare side by side'
                  : 'Temporary session preview · Sign in to save scenarios permanently across devices'}
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDraftInComparison}
                onChange={(e) => setIncludeDraftInComparison(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0D6E52] focus:ring-[#0D6E52]"
              />
              <span>Include active draft in comparison</span>
            </label>
          </div>

          {scenariosError && (
            <div className="px-6 py-4 text-xs text-red-700" role="alert">
              {scenariosError}
            </div>
          )}

          {scenariosLoading ? (
            <div className="px-6 py-8 text-xs text-slate-500">
              Loading saved scenarios…
            </div>
          ) : visibleScenarios.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No saved scenarios yet"
                description="Adjust a spending category above and click Save New Scenario to store it and compare multiple what-if options side by side."
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleScenarios.map((scenario) => {
                const isCompared = comparedIds.includes(scenario.id);
                const isConfirmingDel = confirmDeleteId === scenario.id;

                return (
                  <div
                    key={scenario.id}
                    className={`px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      isCompared ? 'bg-[#0D6E52]/4' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        id={`compare-${scenario.id}`}
                        type="checkbox"
                        checked={isCompared}
                        onChange={() => toggleComparedScenario(scenario.id)}
                        aria-label={`Include ${scenario.name} in comparison`}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0D6E52] focus:ring-[#0D6E52] shrink-0"
                      />
                      <div className="min-w-0">
                        <label
                          htmlFor={`compare-${scenario.id}`}
                          className="text-sm font-semibold text-slate-900 cursor-pointer"
                        >
                          {scenario.name}
                        </label>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {scenario.scopeType === 'group'
                            ? `Group: ${scenario.groupName || 'Shared'}`
                            : 'Personal'}{' '}
                          · {scenario.category} · -{scenario.reductionPercent}% from{' '}
                          <span className="tabular-figure">
                            {formatMinorINR(
                              scenario.baselineMonthlyMinor,
                              settings.numberingStyle
                            )}
                            /mo
                          </span>{' '}
                          · Goal: {scenario.goalTitle}
                        </p>
                        {scenario.notes && (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Note: {scenario.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-7 sm:pl-0">
                      <div className="text-left sm:text-right">
                        <p className="text-sm font-semibold text-[#0D6E52] tabular-figure whitespace-nowrap">
                          {formatMinorINR(
                            scenario.monthlySavingsMinor,
                            settings.numberingStyle
                          )}
                          /mo
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-figure whitespace-nowrap">
                          {formatMinorINR(
                            scenario.annualSavingsMinor,
                            settings.numberingStyle
                          )}
                          /yr
                        </p>
                      </div>

                      <div className="inline-flex items-center gap-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => handleLoadScenario(scenario)}
                          className="font-medium text-[#0D6E52] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Load
                        </button>

                        {isConfirmingDel ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteScenario(scenario.id)}
                              className="px-2 py-0.5 text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(scenario.id)}
                            aria-label={`Delete ${scenario.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Side-by-Side Comparison Matrix */}
        <ScenarioComparisonPanel
          scenarios={scenariosForComparison}
          numberingStyle={settings.numberingStyle}
          onLoadScenario={handleLoadScenario}
          onRemoveFromComparison={(id) => {
            if (id === '__current_draft__') {
              setIncludeDraftInComparison(false);
            } else {
              toggleComparedScenario(id);
            }
          }}
        />
      </section>
    </div>
  );
}
