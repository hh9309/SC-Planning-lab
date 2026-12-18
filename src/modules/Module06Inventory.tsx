import React, { useMemo, useState } from 'react';
import { usePlanning } from '../context/PlanningContext';
import { DualCurveLineChart } from '../components/charts/SvgCharts';
import { KpiMetric, LabeledSlider, SectionHeader, SegmentedControl, formatCurrencyWan } from '../components/ui/Controls';

type AbcClass = 'AX' | 'AY' | 'BX' | 'CZ';

const ABC_CONFIG: Record<AbcClass, { label: string; share: number; cvFactor: number; holdingMult: number; desc: string }> = {
  AX: { label: 'AX 高值高周转稳定件', share: 0.45, cvFactor: 0.65, holdingMult: 1.0, desc: '占库存金额比高但需求平稳，适合精益低安全库存高频补货。' },
  AY: { label: 'AY 高值高波动核心件', share: 0.30, cvFactor: 1.35, holdingMult: 1.15, desc: '价值高且受促销与交付波动影响大，需要精确设定服务水平缓冲。' },
  BX: { label: 'BX 中值常规通用件', share: 0.15, cvFactor: 0.85, holdingMult: 0.9, desc: '适用标准经济订货批量 (EOQ) 与连续检查策略。' },
  CZ: { label: 'CZ 长尾低值辅料件', share: 0.10, cvFactor: 1.55, holdingMult: 0.7, desc: '单价低但缺货影响齐套，宜采用适当高冗余大批量集中采购。' },
};

const SERVICE_Z: Record<string, { label: string; z: number; pct: number }> = {
  '90': { label: '90% 服务水平', z: 1.28, pct: 0.90 },
  '95': { label: '95% 服务水平', z: 1.65, pct: 0.95 },
  '98': { label: '98% 服务水平', z: 2.05, pct: 0.98 },
  '99.5': { label: '99.5% 极高保障', z: 2.58, pct: 0.995 },
};

export const Module06Inventory: React.FC = () => {
  const { activeCase, activePlan, safetyStockDays, setSafetyStockDays, effectiveDemand, effectiveMonths } = usePlanning();
  const [abcSlice, setAbcSlice] = useState<AbcClass>('AX');
  const [serviceKey, setServiceKey] = useState<'90' | '95' | '98' | '99.5'>('95');
  const [policyType, setPolicyType] = useState<'sq' | 'rs'>('sq');
  const [leadTimeDays, setLeadTimeDays] = useState<number>(14);

  const abcMeta = ABC_CONFIG[abcSlice];
  const serviceMeta = SERVICE_Z[serviceKey];

  const monthlyAvgDemand = useMemo(
    () => (effectiveDemand.reduce((s, v) => s + v, 0) / Math.max(1, effectiveDemand.length)) * abcMeta.share,
    [effectiveDemand, abcMeta.share]
  );

  const dailyDemand = monthlyAvgDemand / 30;
  const demandStdMonthly = useMemo(() => {
    const sliced = effectiveDemand.map((d) => d * abcMeta.share);
    const mean = sliced.reduce((s, v) => s + v, 0) / Math.max(1, sliced.length);
    const variance = sliced.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / Math.max(1, sliced.length);
    return Math.sqrt(variance) * abcMeta.cvFactor;
  }, [effectiveDemand, abcMeta]);

  const dailyStd = demandStdMonthly / Math.sqrt(30);
  const annualDemand = monthlyAvgDemand * 12;
  const unitHoldingAnnual = activeCase.costs.holdingCost * 12 * abcMeta.holdingMult;
  const eoq = Math.max(
    50,
    Math.round(Math.sqrt((2 * annualDemand * activeCase.costs.orderingCost) / Math.max(1, unitHoldingAnnual)))
  );

  const safetyStockUnits = Math.round(
    serviceMeta.z * dailyStd * Math.sqrt(leadTimeDays + (policyType === 'rs' ? 7 : 0))
  );
  const reorderPoint = Math.round(dailyDemand * leadTimeDays + safetyStockUnits);

  // Sync Days of Supply from slider vs computed safety stock
  const invSeries = activePlan.periods.map((p) => Math.round(p.endingInventory));
  const ssSeries = activePlan.periods.map((p) => Math.round(p.safetyStockTarget));

  // Build 30-day micro-replenishment sawtooth simulation for selected ABC slice
  const sawtoothDays = Array.from({ length: 15 }, (_, i) => `D${i * 2 + 1}`);
  const sawtoothLevels = useMemo(() => {
    let stock = safetyStockUnits + eoq * 0.75;
    const arr: number[] = [];
    sawtoothDays.forEach((_, idx) => {
      arr.push(Math.max(0, Math.round(stock)));
      const dayBurn = dailyDemand * 2 * (1 + ((idx % 3) - 1) * 0.14);
      stock -= dayBurn;
      if (stock <= reorderPoint) {
        stock += policyType === 'sq' ? eoq : Math.max(eoq * 0.9, reorderPoint + eoq - stock);
      }
    });
    return arr;
  }, [safetyStockUnits, eoq, dailyDemand, reorderPoint, policyType]);

  const avgStockCycle = eoq / 2 + safetyStockUnits;
  const annualHoldingCost = avgStockCycle * unitHoldingAnnual;
  const annualOrderingCost = (annualDemand / Math.max(1, eoq)) * activeCase.costs.orderingCost;
  const turnoverDays = dailyDemand > 0 ? avgStockCycle / dailyDemand : 0;

  return (
    <div className="space-y-6">
      <SectionHeader
        index="06"
        title="库存目标与补货计划"
        subtitle="基于 ABC-XYZ 物料分类与目标服务水平设定安全库存水位，对比连续检查 (s, Q) 与定期盘点 (R, S) 补货策略。"
        rightSlot={
          <SegmentedControl
            ariaLabel="ABC分类切片"
            value={abcSlice}
            onChange={setAbcSlice}
            options={[
              { value: 'AX', label: 'AX 核心稳定' },
              { value: 'AY', label: 'AY 核心波动' },
              { value: 'BX', label: 'BX 常规件' },
              { value: 'CZ', label: 'CZ 长尾件' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="经济订货批量 (EOQ)"
          value={`${eoq.toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
          subtext={`年订货约 ${(annualDemand / Math.max(1, eoq)).toFixed(1)} 次`}
          tone="teal"
        />
        <KpiMetric
          label="动态安全库存 (SS)"
          value={`${safetyStockUnits.toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
          subtext={`${serviceMeta.label} (Z=${serviceMeta.z})`}
        />
        <KpiMetric
          label="再订货点 (ROP)"
          value={`${reorderPoint.toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
          subtext={`提前期 ${leadTimeDays} 天触发补货`}
        />
        <KpiMetric
          label="年化库存持有+订货成本"
          value={formatCurrencyWan(annualHoldingCost + annualOrderingCost)}
          subtext={`预计库存周转 ${turnoverDays.toFixed(1)} 天`}
          tone={turnoverDays > 35 ? 'amber' : 'neutral'}
        />
      </div>

      {/* Main Split: Sawtooth Micro Chart & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">30天滚动补货锯齿轨迹与安全水位</h2>
              <p className="text-xs text-[#64748B]">{abcMeta.label}：{abcMeta.desc}</p>
            </div>
            <SegmentedControl
              ariaLabel="补货策略切片"
              value={policyType}
              onChange={setPolicyType}
              options={[
                { value: 'sq', label: '(s, Q) 连续定量' },
                { value: 'rs', label: '(R, S) 定期补齐' },
              ]}
            />
          </div>

          <DualCurveLineChart
            labels={sawtoothDays}
            series={[
              { key: 'onhand', name: '模拟在库可用量', values: sawtoothLevels, color: '#0F766E', fillArea: true },
              { key: 'rop', name: '再订货点 s', values: sawtoothDays.map(() => reorderPoint), color: '#0369A1', dashed: true },
              { key: 'ss', name: '安全库存下限 SS', values: sawtoothDays.map(() => safetyStockUnits), color: '#B45309', dashed: true },
            ]}
            height={255}
            unit={` ${activeCase.unitLabel}`}
          />
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">库存策略参数切片</h2>
            <p className="text-xs text-[#64748B]">调节服务水平目标与全局安全库存覆盖天数</p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#475569]">目标现货服务水平 (CSL)</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['90', '95', '98', '99.5'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setServiceKey(k)}
                  className={`py-2 px-3 text-xs rounded-lg border font-medium transition-colors cursor-pointer ${
                    serviceKey === k
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-[#FAFBFD] text-[#334155] border-[#E2E8F0] hover:border-[#94A3B8]'
                  }`}
                >
                  {k}% (Z={SERVICE_Z[k].z})
                </button>
              ))}
            </div>
          </div>

          <LabeledSlider
            label="补货供应提前期"
            value={leadTimeDays}
            min={3}
            max={45}
            step={1}
            unit=" 天"
            onChange={setLeadTimeDays}
          />

          <LabeledSlider
            label="全局综合计划安全覆盖天数"
            value={safetyStockDays}
            min={0}
            max={35}
            step={1}
            unit=" 天"
            onChange={setSafetyStockDays}
          />
        </div>
      </div>

      {/* Macro Ending Inventory Trajectory from Active Aggregate Plan */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">全周期综合计划期末库存 vs 目标安全库存带</h2>
          <p className="text-xs text-[#64748B]">检验当前生产计划在淡旺季切换期间的库存蓄水池效应与低库存风险点</p>
        </div>
        <DualCurveLineChart
          labels={effectiveMonths}
          series={[
            { key: 'inv', name: '计划期末库存', values: invSeries, color: '#0369A1', fillArea: true },
            { key: 'target', name: `安全库存目标 (${safetyStockDays}天)`, values: ssSeries, color: '#B45309', dashed: true },
          ]}
          height={230}
          unit={` ${activeCase.unitLabel}`}
        />
      </div>
    </div>
  );
};
