import React, { useMemo, useState } from 'react';
import { usePlanning } from '../context/PlanningContext';
import { SankeyFlowChart, StackedBarLineChart, WaterfallChart } from '../components/charts/SvgCharts';
import { KpiMetric, LabeledSlider, SectionHeader, SegmentedControl, formatCurrencyWan } from '../components/ui/Controls';
import { solvePlanningProblem } from '../engine/lpSolver';

type DeptPerspective = 'executive' | 'sales' | 'operations' | 'finance';

export const Module07Sop: React.FC = () => {
  const {
    activeCase,
    lpOptimalPlan,
    effectiveDemand,
    effectiveMonths,
    regularCapMultiplier,
    overtimeCapMultiplier,
    subcontractCapMultiplier,
    allowBacklog,
    safetyStockDays,
  } = usePlanning();

  const [perspective, setPerspective] = useState<DeptPerspective>('executive');
  const [peakShavingPct, setPeakShavingPct] = useState<number>(0); // Move peak demand to off-peak
  const [priceDiscountPct, setPriceDiscountPct] = useState<number>(0);

  // Apply S&OP Demand Shaping lever: shift peak % above average into off-peak months with exact volume conservation
  const shapedDemand = useMemo(() => {
    if (peakShavingPct === 0) return effectiveDemand;
    const avg = effectiveDemand.reduce((s, v) => s + v, 0) / Math.max(1, effectiveDemand.length);
    const out = [...effectiveDemand];
    let pool = 0;
    for (let i = 0; i < out.length; i++) {
      if (out[i] > avg) {
        const shave = Math.round((out[i] - avg) * (peakShavingPct / 100));
        out[i] -= shave;
        pool += shave;
      }
    }
    const lowIndices = out
      .map((v, i) => ({ v, i }))
      .filter((item) => item.v <= avg)
      .sort((a, b) => a.v - b.v)
      .map((item) => item.i);
    if (lowIndices.length > 0 && pool > 0) {
      const addEach = Math.floor(pool / lowIndices.length);
      let rem = pool - addEach * lowIndices.length;
      lowIndices.forEach((idx) => {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        out[idx] += addEach + extra;
      });
    }
    return out;
  }, [effectiveDemand, peakShavingPct]);

  const sopPlan = useMemo(
    () =>
      solvePlanningProblem({
        caseData: activeCase,
        demand: shapedDemand,
        months: effectiveMonths,
        strategy: 'lp_optimal',
        regularCapMultiplier,
        overtimeCapMultiplier,
        subcontractCapMultiplier,
        allowBacklog,
        safetyStockDays,
        costsOverride: {
          unitPrice: Math.round(activeCase.costs.unitPrice * (1 - priceDiscountPct / 100)),
        },
      }),
    [activeCase, shapedDemand, effectiveMonths, regularCapMultiplier, overtimeCapMultiplier, subcontractCapMultiplier, allowBacklog, safetyStockDays, priceDiscountPct]
  );

  const profitDelta = sopPlan.grossProfit - lpOptimalPlan.grossProfit;

  const waterfallItems = [
    { label: '销售收入', value: sopPlan.revenue, isTotal: true, color: '#0369A1' },
    { label: '物料采购', value: -sopPlan.costBreakdown.material, color: '#64748B' },
    { label: '正常制造', value: -sopPlan.costBreakdown.regular, color: '#475569' },
    { label: '加班外协', value: -(sopPlan.costBreakdown.overtime + sopPlan.costBreakdown.subcontract), color: '#B45309' },
    { label: '库存与缺货', value: -(sopPlan.costBreakdown.holding + sopPlan.costBreakdown.backlog + sopPlan.costBreakdown.smoothing), color: '#BE123C' },
    { label: 'S&OP毛利', value: sopPlan.grossProfit, isTotal: true, color: '#0F766E' },
  ];

  const gapChartData = sopPlan.periods.map((p, i) => ({
    label: p.monthLabel,
    bars: [
      { key: 'supply', name: 'S&OP共识供给', value: p.totalProd, color: '#0F766E' },
      { key: 'inv', name: '期末调节库存', value: p.endingInventory, color: '#0369A1' },
    ],
    lines: [
      { key: 'orig', name: '原销售预测', value: effectiveDemand[i], color: '#94A3B8', dashed: true },
      { key: 'shaped', name: 'S&OP调节后需求', value: shapedDemand[i], color: '#0F172A' },
    ],
  }));

  return (
    <div className="space-y-6">
      <SectionHeader
        index="07"
        title="销售与运营计划（S&OP）"
        subtitle="打通销售、采购、生产与财务四部门目标冲突，通过“需求削峰填谷 + 产能预置”达成单一共识产销计划与利润最大化。"
        rightSlot={
          <SegmentedControl
            ariaLabel="部门协同视角切片"
            value={perspective}
            onChange={setPerspective}
            options={[
              { value: 'executive', label: '总经理综合视图' },
              { value: 'sales', label: '销售与交付' },
              { value: 'operations', label: '制造与供应' },
              { value: 'finance', label: '财务损益视角' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="S&OP 共识营业收入"
          value={formatCurrencyWan(sopPlan.revenue)}
          subtext={`折扣调节 ${priceDiscountPct}%`}
        />
        <KpiMetric
          label="预期供应链毛利"
          value={formatCurrencyWan(sopPlan.grossProfit)}
          subtext={`毛利率 ${(sopPlan.grossMargin * 100).toFixed(1)}%`}
          tone="teal"
        />
        <KpiMetric
          label="协同改善净收益"
          value={`${profitDelta >= 0 ? '+' : ''}${formatCurrencyWan(profitDelta)}`}
          subtext="对比 LP 未削峰基准计划"
          tone={profitDelta >= 0 ? 'teal' : 'amber'}
        />
        <KpiMetric
          label="产销齐套交付率"
          value={`${(sopPlan.fillRate * 100).toFixed(1)}%`}
          subtext={`平均库存 ${Math.round(sopPlan.avgInventory).toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
        />
      </div>

      {/* Main S&OP Charts & Consensus Levers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          {perspective === 'finance' ? (
            <>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">S&OP 财务损益瀑布桥 (P&L Bridge)</h2>
                <p className="text-xs text-[#64748B]">量化展示营业收入向采购、制造、加班溢价与库存成本逐级转化后的毛利结余</p>
              </div>
              <WaterfallChart items={waterfallItems} height={265} />
            </>
          ) : (
            <>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">产销供需平衡与削峰填谷效应</h2>
                <p className="text-xs text-[#64748B]">对比原始销售预测与S&OP需求整形后的月度产能及库存平衡</p>
              </div>
              <StackedBarLineChart data={gapChartData} height={265} unit={` ${activeCase.unitLabel}`} />
            </>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">产销协同调节杠杆</h2>
            <p className="text-xs text-[#64748B]">模拟销售端通过淡季返利/提前交货引导需求平移</p>
          </div>

          <LabeledSlider
            label="旺季需求削峰填谷比例"
            value={peakShavingPct}
            min={0}
            max={45}
            step={5}
            unit="%"
            onChange={setPeakShavingPct}
          />

          <LabeledSlider
            label="淡季促销价格让利幅度"
            value={priceDiscountPct}
            min={0}
            max={8}
            step={0.5}
            unit="%"
            onChange={setPriceDiscountPct}
          />

          <div className="pt-3 border-t border-[#E2E8F0] space-y-2.5 text-xs">
            <div className="font-semibold text-[#0F172A]">四部门 S&OP 共识达成状态</div>
            <div className="flex justify-between py-1 border-b border-[#F1F5F9]">
              <span className="text-[#475569]">销售部门（交付达成）</span>
              <span className="font-mono font-medium text-[#0F766E]">
                {(sopPlan.fillRate * 100).toFixed(1)}% · 已对齐
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#F1F5F9]">
              <span className="text-[#475569]">生产制造（加班外协比）</span>
              <span className="font-mono font-medium text-[#0369A1]">
                {(((sopPlan.totalOvertime + sopPlan.totalSubcontract) / Math.max(1, sopPlan.totalProduction)) * 100).toFixed(1)}% · 可控
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#F1F5F9]">
              <span className="text-[#475569]">采购供应（物料齐套率）</span>
              <span className="font-mono font-medium text-[#0F766E]">100% 匹配排产</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#475569]">财务预算（毛利率底线）</span>
              <span className={`font-mono font-medium ${sopPlan.grossMargin >= 0.25 ? 'text-[#0F766E]' : 'text-[#B45309]'}`}>
                {(sopPlan.grossMargin * 100).toFixed(1)}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Perspective Detail Strip */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs leading-relaxed">
          <div>
            <div className="font-semibold text-[#0F172A] mb-1">需求评审结论 (Demand Review)</div>
            <p className="text-[#475569]">
              当前通过 {peakShavingPct}% 削峰填谷，峰值月需求由{' '}
              <span className="font-mono tabular-nums font-medium text-[#0F172A]">
                {Math.max(...effectiveDemand).toLocaleString('zh-CN')}
              </span>{' '}
              平滑至{' '}
              <span className="font-mono tabular-nums font-medium text-[#0F766E]">
                {Math.max(...shapedDemand).toLocaleString('zh-CN')}
              </span>{' '}
              {activeCase.unitLabel}。
            </p>
          </div>
          <div>
            <div className="font-semibold text-[#0F172A] mb-1">供应评审结论 (Supply Review)</div>
            <p className="text-[#475569]">
              加班与外协溢价总支出{' '}
              <span className="font-mono tabular-nums font-medium text-[#0F172A]">
                {formatCurrencyWan(sopPlan.costBreakdown.overtime + sopPlan.costBreakdown.subcontract)}
              </span>
              ，对比基准计划变动{' '}
              <span className="font-mono tabular-nums font-medium text-[#0F766E]">
                {formatCurrencyWan(
                  sopPlan.costBreakdown.overtime +
                    sopPlan.costBreakdown.subcontract -
                    (lpOptimalPlan.costBreakdown.overtime + lpOptimalPlan.costBreakdown.subcontract)
                )}
              </span>
              。
            </p>
          </div>
          <div>
            <div className="font-semibold text-[#0F172A] mb-1">财务平衡决策 (Pre-S&OP / Exec)</div>
            <p className="text-[#475569]">
              折让 {priceDiscountPct}% 价格对毛利的稀释效应与削峰带来的制造降本净差额为{' '}
              <span className={`font-mono tabular-nums font-semibold ${profitDelta >= 0 ? 'text-[#0F766E]' : 'text-[#BE123C]'}`}>
                {profitDelta >= 0 ? '+' : ''}
                {formatCurrencyWan(profitDelta)}
              </span>
              。
            </p>
          </div>
        </div>
      </div>

      {/* Full-Chain Sankey Resource Flow Diagram */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">全链路产销存资源流向平衡图 (Sankey Flow)</h2>
          <p className="text-xs text-[#64748B]">
            直观呈现期初库存、正常产出、加班弹性与外协补充如何经由 S&amp;OP 枢纽流向市场交付与期末缓冲库存
          </p>
        </div>
        <SankeyFlowChart
          hubLabel="S&OP 供需平衡枢纽"
          unitLabel={activeCase.unitLabel}
          backlogGap={sopPlan.totalBacklogUnits}
          sources={[
            { id: 'init', label: '期初库存', value: activeCase.initialInventory, color: '#64748B' },
            { id: 'reg', label: '正常班产出', value: sopPlan.totalRegular, color: '#0F766E' },
            { id: 'ot', label: '加班弹性产出', value: sopPlan.totalOvertime, color: '#0369A1' },
            { id: 'sub', label: '外协代工补充', value: sopPlan.totalSubcontract, color: '#B45309' },
          ]}
          sinks={[
            {
              id: 'deliv',
              label: '全周期市场交付',
              value: Math.max(0, sopPlan.totalDemand - sopPlan.totalBacklogUnits),
              color: '#0F766E',
            },
            {
              id: 'endInv',
              label: '期末结转缓冲库存',
              value: sopPlan.periods[sopPlan.periods.length - 1]?.endingInventory ?? 0,
              color: '#0369A1',
            },
          ]}
        />
      </div>
    </div>
  );
};
