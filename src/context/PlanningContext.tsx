import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { INDUSTRY_CASES } from '../data/cases';
import { solvePlanningProblem } from '../engine/lpSolver';
import {
  AiDiagnosisResponse,
  IndustryCase,
  ModuleId,
  PlanSummary,
  PlanningStrategy,
} from '../types/planning';

interface PlanningContextValue {
  activeModule: ModuleId;
  setActiveModule: (id: ModuleId) => void;
  activeCaseId: string;
  activeCase: IndustryCase;
  selectCase: (caseId: string) => void;
  horizonMonths: 6 | 12;
  setHorizonMonths: (h: 6 | 12) => void;
  demandGrowthPct: number;
  setDemandGrowthPct: (pct: number) => void;
  promoPeakPct: number;
  setPromoPeakPct: (pct: number) => void;
  customDemand: number[];
  updateMonthDemand: (index: number, value: number) => void;
  resetCaseParameters: () => void;
  strategy: PlanningStrategy;
  setStrategy: (s: PlanningStrategy) => void;
  regularCapMultiplier: number;
  setRegularCapMultiplier: (m: number) => void;
  overtimeCapMultiplier: number;
  setOvertimeCapMultiplier: (m: number) => void;
  subcontractCapMultiplier: number;
  setSubcontractCapMultiplier: (m: number) => void;
  safetyStockDays: number;
  setSafetyStockDays: (days: number) => void;
  allowBacklog: boolean;
  setAllowBacklog: (v: boolean) => void;
  supplierSplitOverrides: Record<string, number>;
  setSupplierSplit: (supplierId: string, share: number) => void;
  effectiveDemand: number[];
  effectiveMonths: string[];
  activePlan: PlanSummary;
  lpOptimalPlan: PlanSummary;
  chasePlan: PlanSummary;
  levelPlan: PlanSummary;
  hybridPlan: PlanSummary;
  aiDiagnosis: AiDiagnosisResponse | null;
  setAiDiagnosis: (d: AiDiagnosisResponse | null) => void;
  completedModules: ModuleId[];
  markModuleVisited: (id: ModuleId) => void;
}

const PlanningContext = createContext<PlanningContextValue | null>(null);

const STORAGE_KEY = 'scps_lab_state_v1';

interface SavedLabState {
  activeModule?: ModuleId;
  activeCaseId?: string;
  horizonMonths?: 6 | 12;
  strategy?: PlanningStrategy;
  completedModules?: ModuleId[];
}

export const PlanningProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialSaved = useMemo<SavedLabState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedLabState) : {};
    } catch {
      return {};
    }
  }, []);

  const [activeModule, setActiveModuleState] = useState<ModuleId>(
    initialSaved.activeModule ?? '02-cases'
  );
  const [activeCaseId, setActiveCaseId] = useState<string>(
    initialSaved.activeCaseId && INDUSTRY_CASES.some((c) => c.id === initialSaved.activeCaseId)
      ? initialSaved.activeCaseId
      : INDUSTRY_CASES[0].id
  );

  const activeCase = useMemo(
    () => INDUSTRY_CASES.find((c) => c.id === activeCaseId) ?? INDUSTRY_CASES[0],
    [activeCaseId]
  );

  const [horizonMonths, setHorizonMonths] = useState<6 | 12>(initialSaved.horizonMonths ?? 12);
  const [demandGrowthPct, setDemandGrowthPct] = useState<number>(0);
  const [promoPeakPct, setPromoPeakPct] = useState<number>(0);
  const [customDemand, setCustomDemand] = useState<number[]>(activeCase.baseDemand);
  const [strategy, setStrategy] = useState<PlanningStrategy>(initialSaved.strategy ?? 'lp_optimal');
  const [regularCapMultiplier, setRegularCapMultiplier] = useState<number>(1);
  const [overtimeCapMultiplier, setOvertimeCapMultiplier] = useState<number>(1);
  const [subcontractCapMultiplier, setSubcontractCapMultiplier] = useState<number>(1);
  const [safetyStockDays, setSafetyStockDays] = useState<number>(activeCase.safetyStockDays);
  const [allowBacklog, setAllowBacklog] = useState<boolean>(true);
  const [supplierSplitOverrides, setSupplierSplitOverrides] = useState<Record<string, number>>({});
  const [aiDiagnosis, setAiDiagnosis] = useState<AiDiagnosisResponse | null>(null);
  const [completedModules, setCompletedModules] = useState<ModuleId[]>(
    initialSaved.completedModules ?? ['02-cases']
  );

  const markModuleVisited = (id: ModuleId) => {
    setCompletedModules((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const setActiveModule = (id: ModuleId) => {
    setActiveModuleState(id);
    markModuleVisited(id);
  };

  const selectCase = (caseId: string) => {
    const found = INDUSTRY_CASES.find((c) => c.id === caseId);
    if (!found) return;
    setActiveCaseId(found.id);
    setCustomDemand([...found.baseDemand]);
    setDemandGrowthPct(0);
    setPromoPeakPct(0);
    setRegularCapMultiplier(1);
    setOvertimeCapMultiplier(1);
    setSubcontractCapMultiplier(1);
    setSafetyStockDays(found.safetyStockDays);
    setSupplierSplitOverrides({});
    setAiDiagnosis(null);
  };

  const resetCaseParameters = () => {
    setCustomDemand([...activeCase.baseDemand]);
    setDemandGrowthPct(0);
    setPromoPeakPct(0);
    setRegularCapMultiplier(1);
    setOvertimeCapMultiplier(1);
    setSubcontractCapMultiplier(1);
    setSafetyStockDays(activeCase.safetyStockDays);
    setAllowBacklog(true);
    setSupplierSplitOverrides({});
    setAiDiagnosis(null);
  };

  const updateMonthDemand = (index: number, value: number) => {
    const safeVal = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
    setCustomDemand((prev) => {
      const next = [...prev];
      next[index] = safeVal;
      return next;
    });
  };

  const setSupplierSplit = (supplierId: string, share: number) => {
    setSupplierSplitOverrides((prev) => ({ ...prev, [supplierId]: share }));
  };

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          activeModule,
          activeCaseId,
          horizonMonths,
          strategy,
          completedModules,
        })
      );
    } catch {
      // ignore storage quota
    }
  }, [activeModule, activeCaseId, horizonMonths, strategy, completedModules]);

  const effectiveDemand = useMemo(() => {
    const slice = customDemand.slice(0, horizonMonths);
    const avg = slice.reduce((s, v) => s + v, 0) / Math.max(1, slice.length);
    return slice.map((val) => {
      const baseScaled = val * (1 + demandGrowthPct / 100);
      // Amplify peak months when promoPeakPct != 0
      const peakFactor = val > avg ? 1 + (promoPeakPct / 100) * ((val - avg) / Math.max(1, avg)) : 1;
      return Math.max(100, Math.round(baseScaled * peakFactor));
    });
  }, [customDemand, horizonMonths, demandGrowthPct, promoPeakPct]);

  const effectiveMonths = useMemo(
    () => activeCase.months.slice(0, horizonMonths),
    [activeCase, horizonMonths]
  );

  const solveFor = (strat: PlanningStrategy) =>
    solvePlanningProblem({
      caseData: activeCase,
      demand: effectiveDemand,
      months: effectiveMonths,
      strategy: strat,
      regularCapMultiplier,
      overtimeCapMultiplier,
      subcontractCapMultiplier,
      allowBacklog,
      safetyStockDays,
    });

  const lpOptimalPlan = useMemo(
    () => solveFor('lp_optimal'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeCase, effectiveDemand, effectiveMonths, regularCapMultiplier, overtimeCapMultiplier, subcontractCapMultiplier, allowBacklog, safetyStockDays]
  );

  const chasePlan = useMemo(
    () => solveFor('chase'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeCase, effectiveDemand, effectiveMonths, regularCapMultiplier, overtimeCapMultiplier, subcontractCapMultiplier, allowBacklog, safetyStockDays]
  );

  const levelPlan = useMemo(
    () => solveFor('level'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeCase, effectiveDemand, effectiveMonths, regularCapMultiplier, overtimeCapMultiplier, subcontractCapMultiplier, allowBacklog, safetyStockDays]
  );

  const hybridPlan = useMemo(
    () => solveFor('hybrid'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeCase, effectiveDemand, effectiveMonths, regularCapMultiplier, overtimeCapMultiplier, subcontractCapMultiplier, allowBacklog, safetyStockDays]
  );

  const activePlan = useMemo(() => {
    if (strategy === 'lp_optimal') return lpOptimalPlan;
    if (strategy === 'chase') return chasePlan;
    if (strategy === 'level') return levelPlan;
    return hybridPlan;
  }, [strategy, lpOptimalPlan, chasePlan, levelPlan, hybridPlan]);

  return (
    <PlanningContext.Provider
      value={{
        activeModule,
        setActiveModule,
        activeCaseId,
        activeCase,
        selectCase,
        horizonMonths,
        setHorizonMonths,
        demandGrowthPct,
        setDemandGrowthPct,
        promoPeakPct,
        setPromoPeakPct,
        customDemand,
        updateMonthDemand,
        resetCaseParameters,
        strategy,
        setStrategy,
        regularCapMultiplier,
        setRegularCapMultiplier,
        overtimeCapMultiplier,
        setOvertimeCapMultiplier,
        subcontractCapMultiplier,
        setSubcontractCapMultiplier,
        safetyStockDays,
        setSafetyStockDays,
        allowBacklog,
        setAllowBacklog,
        supplierSplitOverrides,
        setSupplierSplit,
        effectiveDemand,
        effectiveMonths,
        activePlan,
        lpOptimalPlan,
        chasePlan,
        levelPlan,
        hybridPlan,
        aiDiagnosis,
        setAiDiagnosis,
        completedModules,
        markModuleVisited,
      }}
    >
      {children}
    </PlanningContext.Provider>
  );
};

export function usePlanning() {
  const ctx = useContext(PlanningContext);
  if (!ctx) throw new Error('usePlanning must be used within PlanningProvider');
  return ctx;
}
