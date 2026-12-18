import React, { useEffect, useMemo, useState } from 'react';
import { usePlanning } from '../context/PlanningContext';
import { StackedBarLineChart } from '../components/charts/SvgCharts';
import { KpiMetric, LabeledSlider, SectionHeader, SegmentedControl, formatCurrencyWan } from '../components/ui/Controls';
import { PlanningStrategy } from '../types/planning';

const STRATEGY_NAMES: Record<PlanningStrategy, string> = {
  lp_optimal: 'LP 数学最优解',
  chase: '追逐需求策略 (Chase)',
  level: '均衡产能策略 (Level)',
  hybrid: '混合弹性策略 (Hybrid)',
};

export const Module05Production: React.FC = () => {
  const {
    activeCase,
    strategy,
    setStrategy,
    activePlan,
    regularCapMultiplier,
    setRegularCapMultiplier,
    overtimeCapMultiplier,
    setOvertimeCapMultiplier,
    subcontractCapMultiplier,
    setSubcontractCapMultiplier,
    allowBacklog,
    setAllowBacklog,
  } = usePlanning();

  const [selectedLineId, setSelectedLineId] = useState<string>('all');

  useEffect(() => {
    setSelectedLineId('all');
  }, [activeCase.id]);

  const selectedLine = useMemo(
    () => activeCase.lines.find((l) => l.id === selectedLineId) ?? null,
    [activeCase, selectedLineId]
  );

  const lineRatio = selectedLine
    ? selectedLine.monthlyRegularCap / Math.max(1, activeCase.regularCapPerMonth)
    : 1;

  const regCap = Math.round(activeCase.regularCapPerMonth * regularCapMultiplier * lineRatio);

  const prodChartData = activePlan.periods.map((p) => ({
    label: p.monthLabel,
    bars: [
      { key: 'reg', name: '正常班产出', value: Math.round(p.regularProd * lineRatio), color: '#0F766E' },
      { key: 'ot', name: '加班产出', value: Math.round(p.overtimeProd * lineRatio), color: '#0369A1' },
      { key: 'sub', name: '外协代工', value: Math.round(p.subcontractProd * lineRatio), color: '#B45309' },
    ],
    lines: [
      { key: 'dem', name: '市场需求', value: Math.round(p.demand * lineRatio), color: '#0F172A' },
      { key: 'cap', name: '正常产能上限', value: regCap, color: '#64748B', dashed: true },
    ],
  }));

  const overloadCount = activePlan.periods.filter(
    (p) => p.overtimeProd > 0 || p.subcontractProd > 0
  ).length;

  return (
    <div className="space-y-6">
      <SectionHeader
        index="05"
        title="生产计划与产能平衡"
        subtitle="对比追逐、均衡、混合与线性规划最优四种生产计划模式，按产线切片校验粗能力负荷（RCCP）与加班外协边界。"
        rightSlot={
          <SegmentedControl
            ariaLabel="生产计划策略切片"
            value={strategy}
            onChange={setStrategy}
            options={[
              { value: 'lp_optimal', label: 'LP 数学最优' },
              { value: 'chase', label: '追逐策略' },
              { value: 'level', label: '均衡策略' },
              { value: 'hybrid', label: '混合策略' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="计划总产出量"
          value={`${activePlan.totalProduction.toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
          subtext={STRATEGY_NAMES[strategy]}
          tone="teal"
        />
        <KpiMetric
          label="正常班平均负荷率"
          value={`${(activePlan.avgUtilization * 100).toFixed(1)}%`}
          subtext={`需加班或外协月份：${overloadCount} 期`}
          tone={activePlan.avgUtilization > 0.92 ? 'amber' : 'neutral'}
        />
        <KpiMetric
          label="总生产与平滑成本"
          value={formatCurrencyWan(
            activePlan.costBreakdown.regular +
              activePlan.costBreakdown.overtime +
              activePlan.costBreakdown.subcontract +
              activePlan.costBreakdown.smoothing
          )}
          subtext={`含外协 ${activePlan.totalSubcontract.toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
        />
        <KpiMetric
          label="期末累计缺货量"
          value={`${activePlan.totalBacklogUnits.toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
          subtext={`订单满足率 ${(activePlan.fillRate * 100).toFixed(1)}%`}
          tone={activePlan.totalBacklogUnits > 0 ? 'crimson' : 'teal'}
        />
      </div>

      {/* Main Chart + Capacity Sliders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">月度产能结构与需求匹配</h2>
              <p className="text-xs text-[#64748B]">
                {selectedLine ? `${selectedLine.name}（效率 ${(selectedLine.efficiency * 100).toFixed(0)}%）` : '全厂汇总产线视图'}
              </p>
            </div>
            <SegmentedControl
              ariaLabel="产线切片"
              value={selectedLineId}
              onChange={setSelectedLineId}
              options={[
                { value: 'all', label: '全厂汇总' },
                ...activeCase.lines.map((l) => ({ value: l.id, label: l.name.slice(0, 7) })),
              ]}
            />
          </div>

          <StackedBarLineChart data={prodChartData} height={270} unit={` ${activeCase.unitLabel}`} />
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">产能资源弹性约束</h2>
            <p className="text-xs text-[#64748B]">实时调整产线班制、加班及外协配额倍率</p>
          </div>

          <LabeledSlider
            label="正常班产能倍率"
            value={Math.round(regularCapMultiplier * 100)}
            min={70}
            max={135}
            step={5}
            unit="%"
            onChange={(v) => setRegularCapMultiplier(v / 100)}
          />

          <LabeledSlider
            label="加班上限倍率"
            value={Math.round(overtimeCapMultiplier * 100)}
            min={0}
            max={180}
            step={10}
            unit="%"
            onChange={(v) => setOvertimeCapMultiplier(v / 100)}
          />

          <LabeledSlider
            label="外协代工配额倍率"
            value={Math.round(subcontractCapMultiplier * 100)}
            min={0}
            max={200}
            step={10}
            unit="%"
            onChange={(v) => setSubcontractCapMultiplier(v / 100)}
          />

          <label className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] text-xs cursor-pointer">
            <span className="text-[#334155] font-medium">允许缺货延交（软约束）</span>
            <input
              type="checkbox"
              checked={allowBacklog}
              onChange={(e) => setAllowBacklog(e.target.checked)}
              className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* RCCP Line Load Heatmap Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">分产线粗能力负荷热力矩阵 (RCCP)</h2>
            <p className="text-xs text-[#64748B]">负荷率 = (正常产出 + 加班产出) / (产线额定月产能 × 班制倍率 × 综合效率) · 高于 105% 标记为高负荷告警</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                <th className="py-2 pr-4 text-left font-medium min-w-[160px]">产线 / 车间单元</th>
                {activePlan.periods.map((p) => (
                  <th key={p.monthLabel} className="py-2 px-1.5 text-center font-medium">
                    {p.monthLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {activeCase.lines.map((line) => {
                const ratio = line.monthlyRegularCap / Math.max(1, activeCase.regularCapPerMonth);
                const effCap = Math.max(1, line.monthlyRegularCap * regularCapMultiplier * line.efficiency);
                return (
                  <tr key={line.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#0F172A]">
                      <div>{line.name}</div>
                      <div className="text-[11px] text-[#64748B] font-normal">
                        换模 {line.changeoverHours}h · 效率 {(line.efficiency * 100).toFixed(0)}%
                      </div>
                    </td>
                    {activePlan.periods.map((p) => {
                      const internalOut = (p.regularProd + p.overtimeProd) * ratio;
                      const loadPct = Math.round((internalOut / effCap) * 100);
                      const cellStyle =
                        loadPct > 105
                          ? 'bg-[#BE123C]/12 text-[#BE123C] font-semibold'
                          : loadPct >= 90
                          ? 'bg-[#B45309]/12 text-[#B45309] font-medium'
                          : 'bg-[#0F766E]/8 text-[#0F766E]';
                      return (
                        <td key={p.monthLabel} className="py-2 px-1 text-center">
                          <div className={`py-1.5 px-1 rounded-md font-mono tabular-nums ${cellStyle}`}>
                            {loadPct}%
                          </div>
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
