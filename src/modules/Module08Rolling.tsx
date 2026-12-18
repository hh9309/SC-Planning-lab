import React, { useMemo, useState } from 'react';
import { usePlanning } from '../context/PlanningContext';
import { DualCurveLineChart } from '../components/charts/SvgCharts';
import { KpiMetric, LabeledSlider, SectionHeader, SegmentedControl } from '../components/ui/Controls';
import { solvePlanningProblem } from '../engine/lpSolver';

type CycleStage = 'c1' | 'c2' | 'c3' | 'c4';

export const Module08Rolling: React.FC = () => {
  const { activeCase, effectiveDemand, effectiveMonths, regularCapMultiplier, overtimeCapMultiplier, subcontractCapMultiplier } = usePlanning();
  const [cycleStage, setCycleStage] = useState<CycleStage>('c2');
  const [frozenPeriods, setFrozenPeriods] = useState<number>(2);
  const [shockMagnitudePct, setShockMagnitudePct] = useState<number>(25);

  const horizon = Math.min(6, effectiveDemand.length);
  const monthsSlice = effectiveMonths.slice(0, horizon);
  const baseDem = effectiveDemand.slice(0, horizon);

  // Helper: execute locked production in [0..frozenCount-1] against new demand,
  // carry real (I - B) state into period frozenCount, and LP-reoptimize the remaining horizon.
  const solveRollingWithFreeze = (
    prevPeriods: ReturnType<typeof solvePlanningProblem>['periods'],
    demandSlice: number[],
    regMult: number,
    otMult: number
  ) => {
    if (frozenPeriods <= 0) {
      return solvePlanningProblem({
        caseData: activeCase,
        demand: demandSlice,
        months: monthsSlice,
        strategy: 'lp_optimal',
        regularCapMultiplier: regMult,
        overtimeCapMultiplier: otMult,
        subcontractCapMultiplier,
      }).periods;
    }

    const lockedCount = Math.min(frozenPeriods, demandSlice.length);
    let runInv = activeCase.initialInventory;
    let runBack = 0;
    let runReg = Math.min(
      Math.round(activeCase.regularCapPerMonth * regMult),
      activeCase.initialWorkforceOutput
    );
    const regCap = Math.max(1, Math.round(activeCase.regularCapPerMonth * regMult));
    const totalAvailCap = Math.max(
      1,
      regCap +
        Math.round(activeCase.overtimeCapPerMonth * otMult) +
        Math.round(activeCase.subcontractCapPerMonth * subcontractCapMultiplier)
    );

    const lockedPeriods = prevPeriods.slice(0, lockedCount).map((prev, i) => {
      const P = prev.regularProd;
      const O = prev.overtimeProd;
      const S = prev.subcontractProd;
      const totalProd = P + O + S;
      const net = runInv - runBack + totalProd - demandSlice[i];
      const I = net >= 0 ? net : 0;
      const B = net < 0 ? -net : 0;
      const H = Math.max(0, P - runReg);
      const F = Math.max(0, runReg - P);
      runInv = I;
      runBack = B;
      runReg = P;
      return {
        ...prev,
        demand: demandSlice[i],
        endingInventory: I,
        backlog: B,
        hiredUnits: H,
        firedUnits: F,
        regularUtilization: P / regCap,
        totalUtilization: totalProd / totalAvailCap,
      };
    });

    if (lockedCount >= demandSlice.length) {
      return lockedPeriods;
    }

    const remPlan = solvePlanningProblem({
      caseData: activeCase,
      demand: demandSlice.slice(lockedCount),
      months: monthsSlice.slice(lockedCount),
      strategy: 'lp_optimal',
      regularCapMultiplier: regMult,
      overtimeCapMultiplier: otMult,
      subcontractCapMultiplier,
      initialInventory: runInv - runBack,
      initialWorkforceOutput: runReg,
    });

    return [
      ...lockedPeriods,
      ...remPlan.periods.map((p, idx) => ({ ...p, monthIndex: lockedCount + idx })),
    ];
  };

  // Build 4 rolling cycles:
  // C1: Baseline plan
  // C2: Month 2-3 sudden demand surge (+shockMagnitudePct%)
  // C3: Month 3+ supplier/line disruption (-15% regular capacity, +20% OT allowance)
  // C4: Stabilization & recovery window with capacity restored
  const cyclePlans = useMemo(() => {
    const c1 = solvePlanningProblem({
      caseData: activeCase,
      demand: baseDem,
      months: monthsSlice,
      strategy: 'lp_optimal',
      regularCapMultiplier,
      overtimeCapMultiplier,
      subcontractCapMultiplier,
    });

    const demC2 = baseDem.map((d, i) =>
      i === 1 || i === 2 ? Math.round(d * (1 + shockMagnitudePct / 100)) : d
    );
    const c2Periods = solveRollingWithFreeze(c1.periods, demC2, regularCapMultiplier, overtimeCapMultiplier);

    const demC3 = demC2.map((d, i) => (i >= 3 ? Math.round(d * (1 + shockMagnitudePct / 200)) : d));
    const c3Periods = solveRollingWithFreeze(
      c2Periods,
      demC3,
      regularCapMultiplier * 0.85,
      overtimeCapMultiplier * 1.2
    );

    const c4Periods = solveRollingWithFreeze(c3Periods, demC3, regularCapMultiplier, overtimeCapMultiplier);

    return {
      c1: { name: 'Cycle 1 · 期初基准滚动计划', periods: c1.periods, demand: baseDem },
      c2: { name: `Cycle 2 · 突发订单冲击 (+${shockMagnitudePct}%)`, periods: c2Periods, demand: demC2 },
      c3: { name: 'Cycle 3 · 局部产能/供方扰动 (-15%产能)', periods: c3Periods, demand: demC3 },
      c4: { name: 'Cycle 4 · 复原再平衡滚动窗口', periods: c4Periods, demand: demC3 },
    };
  }, [activeCase, baseDem, monthsSlice, regularCapMultiplier, overtimeCapMultiplier, subcontractCapMultiplier, frozenPeriods, shockMagnitudePct]);

  const currentCycle = cyclePlans[cycleStage];

  // Plan Nervousness Index: avg % change vs C1 across non-frozen periods
  const nervousness = useMemo(() => {
    const diffs = currentCycle.periods.map((p, i) =>
      Math.abs(p.totalProd - cyclePlans.c1.periods[i].totalProd) / Math.max(1, cyclePlans.c1.periods[i].totalProd)
    );
    return (diffs.reduce((s, v) => s + v, 0) / Math.max(1, diffs.length)) * 100;
  }, [currentCycle, cyclePlans.c1]);

  return (
    <div className="space-y-6">
      <SectionHeader
        index="08"
        title="滚动计划与动态调整"
        subtitle="模拟“冻结期 - 缓冲期 - 灵活期”多周期滚动计划更新机制，量化突发插单与供应扰动下的计划抖动率（Plan Nervousness）。"
        rightSlot={
          <SegmentedControl
            ariaLabel="滚动计划周期窗口"
            value={cycleStage}
            onChange={setCycleStage}
            options={[
              { value: 'c1', label: 'Cycle 1 基准' },
              { value: 'c2', label: 'Cycle 2 订单冲击' },
              { value: 'c3', label: 'Cycle 3 供应受限' },
              { value: 'c4', label: 'Cycle 4 复原平衡' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="当前滚动周期窗口"
          value={cycleStage.toUpperCase()}
          subtext={currentCycle.name.split('·')[1]?.trim()}
          tone="teal"
        />
        <KpiMetric
          label="锁定冻结窗口长度"
          value={`${frozenPeriods} 期`}
          subtext="冻结期内主排产不允许变更"
        />
        <KpiMetric
          label="计划抖动率 (Nervousness)"
          value={`${nervousness.toFixed(1)}%`}
          subtext="相对 Cycle 1 排产平均偏移"
          tone={nervousness > 12 ? 'amber' : 'teal'}
        />
        <KpiMetric
          label="扰动窗口需求增量"
          value={`+${(currentCycle.demand.reduce((s, v) => s + v, 0) - baseDem.reduce((s, v) => s + v, 0)).toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
          subtext={`模拟冲击强度 +${shockMagnitudePct}%`}
        />
      </div>

      {/* Chart + Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">滚动排产对比：{currentCycle.name}</h2>
            <p className="text-xs text-[#64748B]">对比期初基准排产与当前滚动更新排产在各期的动态偏差</p>
          </div>
          <DualCurveLineChart
            labels={monthsSlice}
            series={[
              {
                key: 'base',
                name: 'Cycle 1 基准排产',
                values: cyclePlans.c1.periods.map((p) => p.totalProd),
                color: '#94A3B8',
                dashed: true,
              },
              {
                key: 'curr',
                name: '当前滚动排产',
                values: currentCycle.periods.map((p) => p.totalProd),
                color: '#0F766E',
                fillArea: true,
              },
              {
                key: 'dem',
                name: '当前滚动需求',
                values: currentCycle.demand,
                color: '#B45309',
              },
            ]}
            height={250}
            unit={` ${activeCase.unitLabel}`}
          />
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">滚动机制与扰动设置</h2>
            <p className="text-xs text-[#64748B]">观察冻结期长度对吸收外部需求震荡的缓冲作用</p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#475569]">冻结期 (Frozen Zone) 长度</div>
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((fp) => (
                <button
                  key={fp}
                  type="button"
                  onClick={() => setFrozenPeriods(fp)}
                  className={`py-2 text-xs rounded-lg border font-medium transition-colors cursor-pointer ${
                    frozenPeriods === fp
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-[#FAFBFD] text-[#334155] border-[#E2E8F0]'
                  }`}
                >
                  {fp === 0 ? '无冻结' : `前 ${fp} 期锁定`}
                </button>
              ))}
            </div>
          </div>

          <LabeledSlider
            label="突发订单冲击强度"
            value={shockMagnitudePct}
            min={5}
            max={45}
            step={5}
            unit="%"
            formatValue={(v) => `+${v}%`}
            onChange={setShockMagnitudePct}
          />

          <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1.5">
            <div className="font-semibold text-[#0F172A]">时间栅栏区间划分 (Time Fence)</div>
            <div className="text-[#475569]">
              {frozenPeriods === 0
                ? '无冻结期（0 期锁定）：全窗口排产可实时重算'
                : `冻结期（M1–M${frozenPeriods}）：物料已投料，排产锁定`}
            </div>
            <div className="text-[#475569]">
              缓冲期（M{frozenPeriods + 1}–M{Math.min(horizon, frozenPeriods + 2)}）：仅可调整加班与分配
            </div>
            <div className="text-[#475569]">
              {frozenPeriods + 3 <= horizon
                ? `灵活期（M${frozenPeriods + 3}–M${horizon}）：按最新预测自由重算`
                : '灵活期（无）：当前窗口均处于冻结与缓冲带内'}
            </div>
          </div>
        </div>
      </div>

      {/* Rolling Revision Matrix Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#0F172A]">多轮滚动计划偏差追踪表 (Rolling Revision Matrix)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                <th className="py-2 pr-4 text-left font-medium">滚动轮次</th>
                {monthsSlice.map((m, idx) => (
                  <th key={m} className="py-2 px-2 text-right font-medium">
                    {m} {idx < frozenPeriods ? '(冻结)' : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {(['c1', 'c2', 'c3', 'c4'] as CycleStage[]).map((key) => {
                const row = cyclePlans[key];
                const isSelected = key === cycleStage;
                return (
                  <tr
                    key={key}
                    onClick={() => setCycleStage(key)}
                    className={`cursor-pointer ${isSelected ? 'bg-[#0F766E]/6 font-medium' : 'hover:bg-[#FAFBFD]'}`}
                  >
                    <td className="py-2.5 pr-4 text-[#0F172A]">{row.name}</td>
                    {row.periods.map((p, idx) => {
                      const baseVal = cyclePlans.c1.periods[idx].totalProd;
                      const diff = p.totalProd - baseVal;
                      return (
                        <td key={idx} className="py-2.5 px-2 text-right font-mono tabular-nums">
                          <div>{p.totalProd.toLocaleString('zh-CN')}</div>
                          {key !== 'c1' && diff !== 0 && (
                            <div className={`text-[10.5px] ${diff > 0 ? 'text-[#B45309]' : 'text-[#0369A1]'}`}>
                              {diff > 0 ? `+${diff}` : diff}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
