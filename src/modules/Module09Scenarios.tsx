import React, { useMemo, useState } from 'react';
import { usePlanning } from '../context/PlanningContext';
import { StackedBarLineChart } from '../components/charts/SvgCharts';
import { EquilibriumSymphonyAnimation } from '../components/charts/EquilibriumSymphonyAnimation';
import { KpiMetric, LabeledSlider, SectionHeader, SegmentedControl, formatCurrencyWan } from '../components/ui/Controls';
import { solvePlanningProblem } from '../engine/lpSolver';

type ObjectiveFocus = 'balanced' | 'cost_min' | 'service_max';

export const Module09Scenarios: React.FC = () => {
  const { activeCase, effectiveDemand, effectiveMonths, safetyStockDays, allowBacklog } = usePlanning();
  const [objectiveFocus, setObjectiveFocus] = useState<ObjectiveFocus>('balanced');
  const [surgePct, setSurgePct] = useState<number>(25);
  const [crunchPct, setCrunchPct] = useState<number>(20);
  const [expandPct, setExpandPct] = useState<number>(15);
  const [hoveredScenarioId, setHoveredScenarioId] = useState<string | null>(null);

  const scenarios = useMemo(() => {
    const base = solvePlanningProblem({
      caseData: activeCase,
      demand: effectiveDemand,
      months: effectiveMonths,
      strategy: 'lp_optimal',
      allowBacklog,
      safetyStockDays,
    });

    const demandSurge = solvePlanningProblem({
      caseData: activeCase,
      demand: effectiveDemand.map((d) => Math.round(d * (1 + surgePct / 100))),
      months: effectiveMonths,
      strategy: 'lp_optimal',
      allowBacklog,
      safetyStockDays,
    });

    const supplyCrunch = solvePlanningProblem({
      caseData: activeCase,
      demand: effectiveDemand,
      months: effectiveMonths,
      strategy: 'lp_optimal',
      regularCapMultiplier: 1 - crunchPct / 100,
      subcontractCapMultiplier: 0.6,
      allowBacklog,
      safetyStockDays,
    });

    const capacityExpand = solvePlanningProblem({
      caseData: activeCase,
      demand: effectiveDemand,
      months: effectiveMonths,
      strategy: 'lp_optimal',
      regularCapMultiplier: 1 + expandPct / 100,
      allowBacklog,
      safetyStockDays,
    });

    const chaseRef = solvePlanningProblem({
      caseData: activeCase,
      demand: effectiveDemand,
      months: effectiveMonths,
      strategy: 'chase',
      allowBacklog,
      safetyStockDays,
    });

    const levelRef = solvePlanningProblem({
      caseData: activeCase,
      demand: effectiveDemand,
      months: effectiveMonths,
      strategy: 'level',
      allowBacklog,
      safetyStockDays,
    });

    return [
      { id: 'base', name: 'S1 基准最优 (LP)', color: '#0F766E', plan: base },
      { id: 'surge', name: `S2 需求激增 (+${surgePct}%)`, color: '#B45309', plan: demandSurge },
      { id: 'crunch', name: `S3 产能受限 (-${crunchPct}%)`, color: '#BE123C', plan: supplyCrunch },
      { id: 'expand', name: `S4 扩产弹性 (+${expandPct}%)`, color: '#0369A1', plan: capacityExpand },
      { id: 'chase', name: 'S5 追逐策略对照', color: '#64748B', plan: chaseRef },
      { id: 'level', name: 'S6 均衡策略对照', color: '#475569', plan: levelRef },
    ];
  }, [activeCase, effectiveDemand, effectiveMonths, safetyStockDays, allowBacklog, surgePct, crunchPct, expandPct]);

  const recommended = useMemo(() => {
    const scored = scenarios.map((sc) => {
      const costM = sc.plan.costBreakdown.totalOperating / 10000;
      const fill = sc.plan.fillRate * 100;
      const score =
        objectiveFocus === 'cost_min'
          ? -costM + fill * 0.2
          : objectiveFocus === 'service_max'
          ? fill * 2.5 - costM * 0.1
          : fill * 1.2 - costM * 0.5;
      return { ...sc, score };
    });
    return scored.sort((a, b) => b.score - a.score)[0];
  }, [scenarios, objectiveFocus]);

  // Identify Pareto non-dominated scenarios (lower cost & higher fill rate)
  const paretoScenarios = useMemo(() => {
    const nonDominated = scenarios.filter((a) => {
      const aCost = a.plan.costBreakdown.totalOperating;
      const aFill = a.plan.fillRate;
      return !scenarios.some((b) => {
        if (b.id === a.id) return false;
        const bCost = b.plan.costBreakdown.totalOperating;
        const bFill = b.plan.fillRate;
        return bCost <= aCost + 1e-6 && bFill >= aFill - 1e-6 && (bCost < aCost - 1e-6 || bFill > aFill + 1e-6);
      });
    });
    return nonDominated.sort((a, b) => a.plan.costBreakdown.totalOperating - b.plan.costBreakdown.totalOperating);
  }, [scenarios]);

  const paretoIds = useMemo(() => new Set(paretoScenarios.map((s) => s.id)), [paretoScenarios]);
  const inspectedScenario =
    scenarios.find((s) => s.id === hoveredScenarioId) ?? recommended;

  // Pareto SVG dimensions
  const svgW = 540;
  const svgH = 290;
  const padL = 56;
  const padR = 26;
  const padT = 22;
  const padB = 38;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const costs = scenarios.map((s) => s.plan.costBreakdown.totalOperating);
  const minCost = Math.min(...costs) * 0.9;
  const maxCost = Math.max(...costs) * 1.08;
  const fills = scenarios.map((s) => s.plan.fillRate * 100);
  const minFill = Math.max(0, Math.floor(Math.min(...fills) - 5));
  const maxFill = 100.5;

  const sx = (c: number) => padL + ((c - minCost) / Math.max(1, maxCost - minCost)) * plotW;
  const sy = (f: number) => padT + plotH - ((f - minFill) / Math.max(1, maxFill - minFill)) * plotH;

  const paretoLinePoints = paretoScenarios
    .map((sc) => `${sx(sc.plan.costBreakdown.totalOperating)},${sy(sc.plan.fillRate * 100)}`)
    .join(' ');

  const barData = scenarios.slice(0, 4).map((sc) => ({
    label: sc.name.split(' ')[0],
    bars: [
      { key: 'reg', name: '正常制造', value: Math.round(sc.plan.costBreakdown.regular / 10000), color: '#0F766E' },
      { key: 'ot', name: '加班外协', value: Math.round((sc.plan.costBreakdown.overtime + sc.plan.costBreakdown.subcontract) / 10000), color: '#0369A1' },
      { key: 'inv', name: '库存与缺货', value: Math.round((sc.plan.costBreakdown.holding + sc.plan.costBreakdown.backlog + sc.plan.costBreakdown.smoothing) / 10000), color: '#B45309' },
    ],
  }));

  return (
    <div className="space-y-6">
      <SectionHeader
        index="09"
        title="多情景计划仿真与优化"
        subtitle="在同一实验台下并行求解基准最优、需求激增、产能受限与扩产弹性多组情景，绘制成本-服务水平帕累托权衡前沿。"
        rightSlot={
          <SegmentedControl
            ariaLabel="优化目标偏好切片"
            value={objectiveFocus}
            onChange={setObjectiveFocus}
            options={[
              { value: 'balanced', label: '综合均衡帕累托' },
              { value: 'cost_min', label: '总成本最低优先' },
              { value: 'service_max', label: '高交付保障优先' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="当前目标推荐方案"
          value={recommended.name.split(' ')[0]}
          subtext={recommended.name.split(' ').slice(1).join(' ')}
          tone="teal"
        />
        <KpiMetric
          label="推荐方案总运营成本"
          value={formatCurrencyWan(recommended.plan.costBreakdown.totalOperating)}
          subtext={`毛利率 ${(recommended.plan.grossMargin * 100).toFixed(1)}%`}
        />
        <KpiMetric
          label="压力情景最大成本增幅"
          value={`+${formatCurrencyWan(Math.max(...costs) - scenarios[0].plan.costBreakdown.totalOperating)}`}
          subtext="对比 S1 基准最优"
          tone="amber"
        />
        <KpiMetric
          label="受限情景满足率下限"
          value={`${(Math.min(...fills)).toFixed(1)}%`}
          subtext="S3 供应受限压力测试"
          tone={Math.min(...fills) < 92 ? 'crimson' : 'neutral'}
        />
      </div>

      {/* Pareto Frontier + Scenario Cost Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">多情景帕累托权衡前沿 (运营成本 vs 交付率)</h2>
            <p className="text-xs text-[#64748B]">越靠左上方代表“更低成本且更高订单满足率”的帕累托占优方案</p>
          </div>

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-auto bg-[#FAFBFD] rounded-lg border border-[#E2E8F0] select-none"
            onMouseLeave={() => setHoveredScenarioId(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const fillVal = minFill + (maxFill - minFill) * t;
              const y = sy(fillVal);
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                  <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-[#64748B] text-[10.5px] font-mono tabular-nums">
                    {fillVal.toFixed(0)}%
                  </text>
                </g>
              );
            })}

            {/* Pareto Frontier Envelope */}
            {paretoScenarios.length >= 2 && (
              <polyline
                fill="none"
                stroke="#0F766E"
                strokeWidth={1.8}
                strokeDasharray="5 4"
                strokeOpacity={0.75}
                points={paretoLinePoints}
              />
            )}

            {scenarios.map((sc, idx) => {
              const cx = sx(sc.plan.costBreakdown.totalOperating);
              const cy = sy(sc.plan.fillRate * 100);
              const isRec = sc.id === recommended.id;
              const isHovered = sc.id === hoveredScenarioId;
              const isPareto = paretoIds.has(sc.id);
              const labelOffsetY = idx % 2 === 0 ? -8 : 13;
              return (
                <g
                  key={sc.id}
                  onMouseEnter={() => setHoveredScenarioId(sc.id)}
                  className="cursor-pointer"
                >
                  {(isRec || isHovered) && (
                    <circle cx={cx} cy={cy} r={isHovered ? 13 : 11} fill={sc.color} fillOpacity={0.18} />
                  )}
                  {isPareto && !isRec && (
                    <circle cx={cx} cy={cy} r={8.5} fill="none" stroke="#0F766E" strokeWidth={1.2} strokeDasharray="2 2" />
                  )}
                  <circle cx={cx} cy={cy} r={isRec || isHovered ? 6.5 : 5} fill={sc.color} stroke="#FFFFFF" strokeWidth={1.8} />
                  <text
                    x={Math.min(svgW - 44, cx + 8)}
                    y={Math.min(padT + plotH - 6, Math.max(padT + 12, cy + labelOffsetY))}
                    className={`text-[10.5px] font-mono ${isHovered || isRec ? 'fill-[#0F172A] font-semibold' : 'fill-[#334155] font-medium'}`}
                  >
                    {sc.name.split(' ')[0]}
                  </text>
                </g>
              );
            })}
            <text x={svgW / 2} y={svgH - 10} textAnchor="middle" className="fill-[#475569] text-[11px]">
              全周期总运营成本（元，越靠左越低）
            </text>
          </svg>

          {/* Interactive Scenario Inspection Strip */}
          <div className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: inspectedScenario.color }} />
              <strong className="text-[#0F172A]">{inspectedScenario.name}</strong>
              {paretoIds.has(inspectedScenario.id) && (
                <span className="text-[#0F766E] font-medium">· 位于帕累托最优前沿</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
              <span>成本 {formatCurrencyWan(inspectedScenario.plan.costBreakdown.totalOperating)}</span>
              <span>满足率 {(inspectedScenario.plan.fillRate * 100).toFixed(1)}%</span>
              <span className="text-[#0F766E]">毛利 {formatCurrencyWan(inspectedScenario.plan.grossProfit)}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">情景成本结构拆解（单位：万元）</h2>
            <p className="text-xs text-[#64748B]">对比不同压力参数下的正常制造、加班外协与库存缺货成本</p>
          </div>
          <StackedBarLineChart data={barData} height={215} unit=" 万元" />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#E2E8F0]">
            <LabeledSlider
              label="S2 需求激增"
              value={surgePct}
              min={10}
              max={50}
              step={5}
              unit="%"
              formatValue={(v) => `+${v}%`}
              onChange={setSurgePct}
            />
            <LabeledSlider
              label="S3 产能缩减"
              value={crunchPct}
              min={10}
              max={40}
              step={5}
              unit="%"
              formatValue={(v) => `-${v}%`}
              onChange={setCrunchPct}
            />
            <LabeledSlider
              label="S4 扩产幅度"
              value={expandPct}
              min={5}
              max={35}
              step={5}
              unit="%"
              formatValue={(v) => `+${v}%`}
              onChange={setExpandPct}
            />
          </div>
        </div>
      </div>

      {/* Full Scenario Comparison Matrix */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#0F172A]">六情景综合指标对比矩阵</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                <th className="py-2 pr-4 text-left font-medium">情景方案</th>
                <th className="py-2 px-3 text-right font-medium">总需求量</th>
                <th className="py-2 px-3 text-right font-medium">总产出量</th>
                <th className="py-2 px-3 text-right font-medium">正常班负荷</th>
                <th className="py-2 px-3 text-right font-medium">平均库存</th>
                <th className="py-2 px-3 text-right font-medium">订单满足率</th>
                <th className="py-2 px-3 text-right font-medium">总运营成本</th>
                <th className="py-2 pl-3 text-right font-medium">供应链毛利</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {scenarios.map((sc) => {
                const isRec = sc.id === recommended.id;
                return (
                  <tr key={sc.id} className={isRec ? 'bg-[#0F766E]/6 font-medium' : 'hover:bg-[#FAFBFD]'}>
                    <td className="py-2.5 pr-4 text-[#0F172A]">
                      {sc.name}
                      {isRec && <span className="ml-2 text-[#0F766E]">· 推荐</span>}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {sc.plan.totalDemand.toLocaleString('zh-CN')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {sc.plan.totalProduction.toLocaleString('zh-CN')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {(sc.plan.avgUtilization * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {Math.round(sc.plan.avgInventory).toLocaleString('zh-CN')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {(sc.plan.fillRate * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatCurrencyWan(sc.plan.costBreakdown.totalOperating)}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-[#0F766E]">
                      {formatCurrencyWan(sc.plan.grossProfit)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Interactive Essence & Equilibrium Symphony Animation */}
      <EquilibriumSymphonyAnimation
        scenarios={scenarios.slice(0, 4).map((sc) => ({
          id: sc.id as 'base' | 'surge' | 'crunch' | 'expand',
          label: sc.name,
          color: sc.color,
          plan: sc.plan,
        }))}
        surgePct={surgePct}
        crunchPct={crunchPct}
        expandPct={expandPct}
        unitLabel={activeCase.unitLabel}
      />
    </div>
  );
};
