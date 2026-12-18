import React, { useEffect, useMemo, useState } from 'react';
import { usePlanning } from '../context/PlanningContext';
import { DualCurveLineChart, StackedBarLineChart } from '../components/charts/SvgCharts';
import { KpiMetric, LabeledSlider, SectionHeader, SegmentedControl, formatCurrencyWan } from '../components/ui/Controls';

export const Module03Demand: React.FC = () => {
  const {
    activeCase,
    effectiveDemand,
    effectiveMonths,
    customDemand,
    updateMonthDemand,
    demandGrowthPct,
    setDemandGrowthPct,
    promoPeakPct,
    setPromoPeakPct,
    resetCaseParameters,
  } = usePlanning();

  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('all');
  const [forecastMethod, setForecastMethod] = useState<'consensus' | 'moving_avg' | 'exponential'>('consensus');

  useEffect(() => {
    setSelectedFamilyId('all');
  }, [activeCase.id]);

  const activeFamily = useMemo(
    () => activeCase.productFamilies.find((f) => f.id === selectedFamilyId) ?? null,
    [activeCase, selectedFamilyId]
  );

  const familyShare = activeFamily ? activeFamily.share : 1;
  const slicedDemand = useMemo(
    () => effectiveDemand.map((d) => Math.round(d * familyShare)),
    [effectiveDemand, familyShare]
  );

  const statForecast = useMemo(() => {
    if (forecastMethod === 'moving_avg') {
      return slicedDemand.map((_, idx) => {
        const w = slicedDemand.slice(Math.max(0, idx - 2), idx + 1);
        return Math.round(w.reduce((s, v) => s + v, 0) / w.length);
      });
    }
    if (forecastMethod === 'exponential') {
      const alpha = 0.42;
      const out: number[] = [];
      slicedDemand.forEach((v, idx) => {
        out.push(idx === 0 ? v : Math.round(alpha * v + (1 - alpha) * out[idx - 1]));
      });
      return out;
    }
    // Consensus baseline from original case demand * familyShare
    return activeCase.baseDemand
      .slice(0, slicedDemand.length)
      .map((d) => Math.round(d * familyShare));
  }, [slicedDemand, forecastMethod, activeCase, familyShare]);

  const vol = activeFamily ? activeFamily.demandVolatility : 0.16;
  const bandLower = slicedDemand.map((v) => Math.round(v * (1 - vol)));
  const bandUpper = slicedDemand.map((v) => Math.round(v * (1 + vol)));

  const totalUnits = slicedDemand.reduce((s, v) => s + v, 0);
  const unitPrice = activeFamily ? activeFamily.unitPrice : activeCase.costs.unitPrice;
  const salesRevenue = totalUnits * unitPrice;
  const avgVal = totalUnits / Math.max(1, slicedDemand.length);
  const stdVal = Math.sqrt(
    slicedDemand.reduce((s, v) => s + Math.pow(v - avgVal, 2), 0) / Math.max(1, slicedDemand.length)
  );
  const cv = avgVal > 0 ? (stdVal / avgVal) * 100 : 0;

  const mape = useMemo(() => {
    const errs = slicedDemand.map((d, i) => Math.abs(d - statForecast[i]) / Math.max(1, d));
    return (errs.reduce((s, e) => s + e, 0) / Math.max(1, errs.length)) * 100;
  }, [slicedDemand, statForecast]);

  // Stacked breakdown by product family
  const familyColors = ['#0F766E', '#0369A1', '#64748B'];
  const familyStackData = effectiveMonths.map((m, idx) => ({
    label: m,
    bars: activeCase.productFamilies.map((f, fi) => ({
      key: f.id,
      name: f.name,
      value: Math.round(effectiveDemand[idx] * f.share),
      color: familyColors[fi % familyColors.length],
    })),
    lines: [
      {
        key: 'total',
        name: '总销售目标',
        value: effectiveDemand[idx],
        color: '#0F172A',
      },
    ],
  }));

  return (
    <div className="space-y-6">
      <SectionHeader
        index="03"
        title="市场需求与销售计划"
        subtitle="按产品族与预测方法切片分析市场订单结构，调整增长率与促销波峰弹性，并直接编辑月度共识需求。"
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              ariaLabel="产品族切片"
              value={selectedFamilyId}
              onChange={setSelectedFamilyId}
              options={[
                { value: 'all', label: '全部产品族' },
                ...activeCase.productFamilies.map((f) => ({
                  value: f.id,
                  label: f.name.slice(0, 8),
                })),
              ]}
            />
            <button
              type="button"
              onClick={resetCaseParameters}
              className="px-3 py-1.5 text-xs rounded-lg border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
            >
              恢复基准需求
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="周期总需求量"
          value={`${totalUnits.toLocaleString('zh-CN')} ${activeCase.unitLabel}`}
          subtext={activeFamily ? activeFamily.name : '全品类汇总'}
          tone="teal"
        />
        <KpiMetric
          label="预计销售收入"
          value={formatCurrencyWan(salesRevenue)}
          subtext={`均价 ${unitPrice.toLocaleString('zh-CN')} 元/${activeCase.unitLabel}`}
        />
        <KpiMetric
          label="需求变异系数 CV"
          value={`${cv.toFixed(1)}%`}
          subtext={`峰谷比 ${(Math.max(...slicedDemand) / Math.max(1, Math.min(...slicedDemand))).toFixed(2)}x`}
          tone={cv > 28 ? 'amber' : 'neutral'}
        />
        <KpiMetric
          label="预测偏差 MAPE"
          value={`${mape.toFixed(1)}%`}
          subtext={forecastMethod === 'consensus' ? '相对基准需求偏差' : '统计平滑拟合偏差'}
        />
      </div>

      {/* Main Chart + Slicer Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">需求预测曲线与置信区间</h2>
              <p className="text-xs text-[#64748B]">对比共识销售计划、统计基准预测与需求波动上下界</p>
            </div>
            <SegmentedControl
              ariaLabel="预测对比模型"
              value={forecastMethod}
              onChange={setForecastMethod}
              options={[
                { value: 'consensus', label: '原始基准对比' },
                { value: 'moving_avg', label: '3期移动平均' },
                { value: 'exponential', label: '指数平滑拟合' },
              ]}
            />
          </div>

          <DualCurveLineChart
            labels={effectiveMonths}
            series={[
              { key: 'effective', name: '当前共识销售计划', values: slicedDemand, color: '#0F766E', fillArea: true },
              { key: 'stat', name: '统计参照基线', values: statForecast, color: '#0369A1', dashed: true },
            ]}
            band={{ lower: bandLower, upper: bandUpper, color: '#0F766E', label: '需求波动置信区间' }}
            unit={` ${activeCase.unitLabel}`}
          />
        </div>

        {/* Right: Demand Drivers & Sliders */}
        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">市场驱动因子调节</h2>
            <p className="text-xs text-[#64748B]">参数调节会同步驱动后续供应、生产与S&OP平衡</p>
          </div>

          <LabeledSlider
            label="宏观市场增长预期"
            value={demandGrowthPct}
            min={-25}
            max={40}
            step={1}
            unit="%"
            formatValue={(v) => `${v > 0 ? '+' : ''}${v}%`}
            onChange={setDemandGrowthPct}
          />

          <LabeledSlider
            label="旺季促销脉冲放大"
            value={promoPeakPct}
            min={-30}
            max={60}
            step={2}
            unit="%"
            formatValue={(v) => `${v > 0 ? '+' : ''}${v}%`}
            onChange={setPromoPeakPct}
          />

          <div className="pt-3 border-t border-[#E2E8F0] space-y-2.5">
            <div className="text-xs font-semibold text-[#0F172A]">产品族结构占比</div>
            {activeCase.productFamilies.map((fam) => (
              <div key={fam.id} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#334155] truncate pr-2">{fam.name}</span>
                  <span className="font-mono tabular-nums text-[#0F172A] font-medium">
                    {(fam.share * 100).toFixed(0)}% · 毛利 {fam.unitMargin}元
                  </span>
                </div>
                <div className="h-1.5 bg-[#EFF2F6] rounded-sm overflow-hidden">
                  <div className="h-full bg-[#0F766E]" style={{ width: `${fam.share * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Product Family Stacked Breakdown + Inline Editable Monthly Demand */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
          <h2 className="text-base font-semibold text-[#0F172A]">分产品族月度需求构成切片</h2>
          <StackedBarLineChart data={familyStackData} height={240} unit={` ${activeCase.unitLabel}`} />
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">月度基准需求手动微调</h2>
            <p className="text-xs text-[#64748B]">直接输入大客户追加订单或单月调整数值</p>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {effectiveMonths.map((m, idx) => (
              <label key={m} className="block space-y-1">
                <span className="text-[11px] text-[#64748B] block">{m}</span>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={customDemand[idx]}
                  onChange={(e) => updateMonthDemand(idx, Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#FAFBFD] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
