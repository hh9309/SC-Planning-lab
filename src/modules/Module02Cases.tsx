import React, { useMemo, useState } from 'react';
import { INDUSTRY_CASES } from '../data/cases';
import { usePlanning } from '../context/PlanningContext';
import { RadarComparisonChart } from '../components/charts/SvgCharts';
import { SectionHeader, SegmentedControl } from '../components/ui/Controls';
import { CaseCategory } from '../types/planning';

const CATEGORY_LABELS: Record<CaseCategory, string> = {
  all: '全部行业场景',
  seasonal: '强季节脉冲型',
  capacity_constrained: '产能刚性受限型',
  long_lead_time: '长交期瓶颈型',
  perishable_fast: '短保高周转型',
};

export const Module02Cases: React.FC = () => {
  const { activeCaseId, selectCase, setActiveModule } = usePlanning();
  const [categoryFilter, setCategoryFilter] = useState<CaseCategory>('all');
  const [inspectedId, setInspectedId] = useState<string>(activeCaseId);

  const filteredCases = useMemo(
    () =>
      categoryFilter === 'all'
        ? INDUSTRY_CASES
        : INDUSTRY_CASES.filter((c) => c.category === categoryFilter),
    [categoryFilter]
  );

  const inspectedCase = useMemo(
    () => INDUSTRY_CASES.find((c) => c.id === inspectedId) ?? INDUSTRY_CASES[0],
    [inspectedId]
  );

  const radarAxes = [
    { key: 'demandVolatility', label: '需求波动', value: inspectedCase.complexityScores.demandVolatility },
    { key: 'capacityRigidity', label: '产能刚性', value: inspectedCase.complexityScores.capacityRigidity },
    { key: 'supplyRisk', label: '供应风险', value: inspectedCase.complexityScores.supplyRisk },
    { key: 'holdingSensitivity', label: '持有敏感', value: inspectedCase.complexityScores.holdingSensitivity },
    { key: 'stockoutPenalty', label: '缺货惩罚', value: inspectedCase.complexityScores.stockoutPenalty },
    { key: 'bomComplexity', label: 'BOM复杂', value: inspectedCase.complexityScores.bomComplexity },
  ];

  const maxD = Math.max(...inspectedCase.baseDemand);
  const minD = Math.min(...inspectedCase.baseDemand);

  return (
    <div className="space-y-6">
      <SectionHeader
        index="02"
        title="六大实战案例库"
        subtitle="覆盖汽车电驱、消费家电、冷链乳品、生物医药、工业控制与跨境电商六大典型供应链场景，一键载入全局实验沙盘。"
        rightSlot={
          <SegmentedControl
            ariaLabel="行业类型切片"
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={[
              { value: 'all', label: '全部场景' },
              { value: 'seasonal', label: '强季节性' },
              { value: 'capacity_constrained', label: '产能受限' },
              { value: 'long_lead_time', label: '长交期' },
              { value: 'perishable_fast', label: '短保高周转' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: 6 Case Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredCases.map((item) => {
            const isActive = item.id === activeCaseId;
            const isInspected = item.id === inspectedCase.id;
            const peakRatio = (Math.max(...item.baseDemand) / Math.min(...item.baseDemand)).toFixed(1);
            const avgDemand = Math.round(item.baseDemand.reduce((s, v) => s + v, 0) / item.baseDemand.length);

            return (
              <div
                key={item.id}
                onClick={() => setInspectedId(item.id)}
                className={`bg-white rounded-xl p-4 border transition-all cursor-pointer flex flex-col justify-between ${
                  isInspected
                    ? 'border-[#0F766E] ring-1 ring-[#0F766E]/25'
                    : 'border-[#E2E8F0] hover:border-[#94A3B8]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>
                      {item.code} · {item.industry}
                    </span>
                    <span className={isActive ? 'text-[#0F766E] font-semibold' : ''}>
                      {isActive ? '当前已载入' : CATEGORY_LABELS[item.category]}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-[15px] font-semibold text-[#0F172A]">{item.name}</h3>
                  <p className="mt-1.5 text-xs text-[#475569] leading-relaxed line-clamp-2">{item.summary}</p>
                </div>

                {/* Mini Demand Sparkline */}
                <div className="mt-3 pt-3 border-t border-[#F1F5F9]">
                  <div className="flex items-end gap-1 h-8">
                    {item.baseDemand.map((val, idx) => {
                      const hPct = Math.round((val / Math.max(...item.baseDemand)) * 100);
                      return (
                        <div
                          key={idx}
                          className="flex-1 rounded-t-[2px]"
                          style={{
                            height: `${Math.max(18, hPct)}%`,
                            backgroundColor: isActive ? '#0F766E' : '#94A3B8',
                            opacity: isActive ? 0.75 : 0.45,
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B] font-mono tabular-nums">
                    <span>月均 {avgDemand.toLocaleString('zh-CN')} {item.unitLabel}</span>
                    <span>峰谷比 {peakRatio}x</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right 5 cols: Case Deep Inspector + Radar + Load CTA */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-[#64748B]">
                {inspectedCase.code} · {inspectedCase.industry}
              </div>
              <h2 className="mt-1 text-lg font-semibold text-[#0F172A]">{inspectedCase.name}</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                selectCase(inspectedCase.id);
                setActiveModule('03-demand');
              }}
              className="px-3.5 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {inspectedCase.id === activeCaseId ? '进入需求实验 →' : '载入此案例并实验'}
            </button>
          </div>

          <p className="text-xs text-[#475569] leading-relaxed">{inspectedCase.keyChallenge}</p>

          <div className="py-2 border-y border-[#E2E8F0]">
            <div className="text-xs font-medium text-[#475569] mb-1">供应链计划复杂度六维雷达</div>
            <RadarComparisonChart axes={radarAxes} size={236} />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">月度需求区间</div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#0F172A]">
                {minD.toLocaleString('zh-CN')} – {maxD.toLocaleString('zh-CN')} {inspectedCase.unitLabel}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">正常班月产能</div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#0F172A]">
                {inspectedCase.regularCapPerMonth.toLocaleString('zh-CN')} {inspectedCase.unitLabel}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">核心产品族</div>
              <div className="mt-0.5 font-semibold text-[#0F172A]">
                {inspectedCase.productFamilies.length} 个主要产品线
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">安全库存策略</div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#0F172A]">
                {inspectedCase.safetyStockDays} 天覆盖
              </div>
            </div>
          </div>

          {inspectedCase.id !== activeCaseId && (
            <button
              type="button"
              onClick={() => selectCase(inspectedCase.id)}
              className="w-full py-2 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              仅切换当前全局案例（留在案例库）
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
