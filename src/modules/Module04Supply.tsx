import React, { useEffect, useMemo, useState } from 'react';
import { usePlanning } from '../context/PlanningContext';
import { StackedBarLineChart } from '../components/charts/SvgCharts';
import { KpiMetric, LabeledSlider, SectionHeader, SegmentedControl, formatCurrencyWan } from '../components/ui/Controls';

export const Module04Supply: React.FC = () => {
  const { activeCase, activePlan, effectiveMonths, supplierSplitOverrides, setSupplierSplit } = usePlanning();
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [procurementMode, setProcurementMode] = useState<'dual' | 'cost_first' | 'resilient'>('dual');

  const groups = useMemo(
    () => Array.from(new Set(activeCase.suppliers.map((s) => s.materialGroup))),
    [activeCase]
  );

  const primaryGroupName = groups[0];
  const dualSourcePair = useMemo(
    () => activeCase.suppliers.filter((s) => s.materialGroup === primaryGroupName),
    [activeCase.suppliers, primaryGroupName]
  );
  const mainDual = dualSourcePair[0];
  const backupDual = dualSourcePair[1];

  useEffect(() => {
    setSelectedGroup('all');
    setProcurementMode('dual');
  }, [activeCase.id]);

  const handleModeChange = (mode: 'dual' | 'cost_first' | 'resilient') => {
    setProcurementMode(mode);
    if (mainDual && backupDual) {
      if (mode === 'cost_first') {
        setSupplierSplit(mainDual.id, 0.95);
        setSupplierSplit(backupDual.id, 0.05);
      } else if (mode === 'resilient') {
        setSupplierSplit(mainDual.id, 0.55);
        setSupplierSplit(backupDual.id, 0.45);
      } else {
        setSupplierSplit(mainDual.id, mainDual.defaultShare);
        setSupplierSplit(backupDual.id, backupDual.defaultShare);
      }
    }
  };

  // Single source of truth: user slider overrides or case defaults
  const supplierAllocations = useMemo(() => {
    return activeCase.suppliers.map((sup) => ({
      ...sup,
      effectiveShare: supplierSplitOverrides[sup.id] ?? sup.defaultShare,
    }));
  }, [activeCase.suppliers, supplierSplitOverrides]);

  const filteredSuppliers = useMemo(
    () =>
      selectedGroup === 'all'
        ? supplierAllocations
        : supplierAllocations.filter((s) => s.materialGroup === selectedGroup),
    [supplierAllocations, selectedGroup]
  );

  const backupSuppliers = supplierAllocations.filter((s) => s.tier === '备用弹性');

  const avgLeadTime =
    supplierAllocations.reduce((s, sup) => s + sup.leadTimeWeeks * sup.effectiveShare, 0) /
    Math.max(1, supplierAllocations.reduce((s, sup) => s + sup.effectiveShare, 0));

  const weightedRisk =
    supplierAllocations.reduce((s, sup) => s + sup.riskScore * sup.effectiveShare, 0) /
    Math.max(1, supplierAllocations.reduce((s, sup) => s + sup.effectiveShare, 0));

  const totalMaterialSpend = activePlan.costBreakdown.material;

  // Feasible monthly group capacity under active dual-source split ratios
  const primaryGroupAllocations = supplierAllocations.filter((s) => s.materialGroup === primaryGroupName);
  const primaryGroupCap =
    primaryGroupAllocations.length <= 1
      ? primaryGroupAllocations[0]?.maxCapacityPerMonth ?? activeCase.regularCapPerMonth
      : Math.floor(
          Math.min(
            ...primaryGroupAllocations.map((s) =>
              s.effectiveShare > 0.001 ? s.maxCapacityPerMonth / s.effectiveShare : Infinity
            )
          )
        );

  const currentMainShare = mainDual
    ? supplierSplitOverrides[mainDual.id] ?? mainDual.defaultShare
    : 1;

  const mrpChartData = activePlan.periods.map((p, idx) => {
    const prod = p.totalProd;
    const coreAlloc = Math.round(prod * currentMainShare);
    const backupAlloc = Math.max(0, prod - coreAlloc);
    return {
      label: effectiveMonths[idx],
      bars: [
        { key: 'core', name: '主力供应商供货', value: coreAlloc, color: '#0F766E' },
        { key: 'backup', name: '备用弹性供货', value: backupAlloc, color: '#0369A1' },
      ],
      lines: [
        {
          key: 'cap',
          name: '按当前配比月供上限',
          value: Math.round(primaryGroupCap > 0 && Number.isFinite(primaryGroupCap) ? primaryGroupCap : activeCase.regularCapPerMonth * 1.1),
          color: '#B45309',
          dashed: true,
        },
      ],
    };
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        index="04"
        title="供应计划与采购协同"
        subtitle="承接主生产计划BOM毛需求，协调关键物料多源分配比例、采购提前期偏移与供应商产能瓶颈校验。"
        rightSlot={
          <SegmentedControl
            ariaLabel="采购寻源策略"
            value={procurementMode}
            onChange={handleModeChange}
            options={[
              { value: 'dual', label: '均衡双源协同' },
              { value: 'cost_first', label: '成本优先集中' },
              { value: 'resilient', label: '韧性备份加权' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="周期采购物料总额"
          value={formatCurrencyWan(totalMaterialSpend)}
          subtext={`占总成本 ${((totalMaterialSpend / Math.max(1, activePlan.costBreakdown.totalAllIn)) * 100).toFixed(1)}%`}
        />
        <KpiMetric
          label="加权平均采购前置期"
          value={`${avgLeadTime.toFixed(1)} 周`}
          subtext={`最长瓶颈物料 ${Math.max(...activeCase.suppliers.map((s) => s.leadTimeWeeks))} 周`}
          tone={avgLeadTime > 8 ? 'amber' : 'neutral'}
        />
        <KpiMetric
          label="供应链综合风险指数"
          value={`${weightedRisk.toFixed(0)} / 100`}
          subtext={weightedRisk > 60 ? '建议提高备用源配比' : '供应风险处于可控区间'}
          tone={weightedRisk > 60 ? 'amber' : 'teal'}
        />
        <KpiMetric
          label="准时交付率基准 (OTD)"
          value={`${((supplierAllocations.reduce((s, x) => s + x.onTimeRate * x.effectiveShare, 0) / Math.max(1, supplierAllocations.reduce((s, x) => s + x.effectiveShare, 0))) * 100).toFixed(1)}%`}
          subtext={`${backupSuppliers.length} 家备用弹性供应商在库`}
        />
      </div>

      {/* Main Chart + Dual Sourcing Slicer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">关键物料月度齐套需求与供方分配</h2>
            <p className="text-xs text-[#64748B]">
              按当前生产计划反推关键物料（{primaryGroupName}）各月拉动需求与主备供方产能校验
            </p>
          </div>
          <StackedBarLineChart data={mrpChartData} height={260} unit={` ${activeCase.unitLabel}`} />
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">双源比例动态切片</h2>
            <p className="text-xs text-[#64748B]">调整核心瓶颈物料的主供与备供份额</p>
          </div>

          {mainDual && backupDual ? (
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1">
                <div className="font-semibold text-[#0F172A]">{mainDual.materialGroup}</div>
                <div className="text-[#475569]">
                  主供：{mainDual.supplierName}（交期 {mainDual.leadTimeWeeks}周 · {mainDual.unitCost}元）
                </div>
                <div className="text-[#475569]">
                  备供：{backupDual.supplierName}（交期 {backupDual.leadTimeWeeks}周 · {backupDual.unitCost}元）
                </div>
              </div>

              <LabeledSlider
                label="主供配额占比"
                value={Math.round(currentMainShare * 100)}
                min={30}
                max={95}
                step={5}
                unit="%"
                onChange={(pct) => {
                  const s1 = pct / 100;
                  setSupplierSplit(mainDual.id, s1);
                  setSupplierSplit(backupDual.id, Number((1 - s1).toFixed(2)));
                }}
              />

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg border border-[#E2E8F0]">
                  <div className="text-[#64748B]">加权单位采购成本</div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#0F172A]">
                    {Math.round(
                      mainDual.unitCost * currentMainShare + backupDual.unitCost * (1 - currentMainShare)
                    )}{' '}
                    元
                  </div>
                </div>
                <div className="p-2.5 rounded-lg border border-[#E2E8F0]">
                  <div className="text-[#64748B]">加权供应风险分</div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#0F172A]">
                    {Math.round(
                      mainDual.riskScore * currentMainShare + backupDual.riskScore * (1 - currentMainShare)
                    )}{' '}
                    / 100
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#64748B]">当前物料组采用单源战略直供模式。</p>
          )}
        </div>
      </div>

      {/* Supplier Matrix Table with Material Group Filter */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#0F172A]">供应商协同档案与交期矩阵</h2>
          <SegmentedControl
            ariaLabel="物料组筛选"
            value={selectedGroup}
            onChange={setSelectedGroup}
            options={[
              { value: 'all', label: '全部物料组' },
              ...groups.map((g) => ({ value: g, label: g.slice(0, 8) })),
            ]}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                <th className="py-2.5 pr-4 font-medium">物料组</th>
                <th className="py-2.5 pr-4 font-medium">供应商名称</th>
                <th className="py-2.5 pr-4 font-medium">定位层级</th>
                <th className="py-2.5 px-3 font-medium text-right">配额占比</th>
                <th className="py-2.5 px-3 font-medium text-right">提前期(周)</th>
                <th className="py-2.5 px-3 font-medium text-right">MOQ</th>
                <th className="py-2.5 px-3 font-medium text-right">月产能上限</th>
                <th className="py-2.5 px-3 font-medium text-right">准时率</th>
                <th className="py-2.5 pl-3 font-medium text-right">风险评级</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filteredSuppliers.map((sup) => (
                <tr key={sup.id} className="hover:bg-[#FAFBFD]">
                  <td className="py-2.5 pr-4 font-medium text-[#0F172A]">{sup.materialGroup}</td>
                  <td className="py-2.5 pr-4 text-[#334155]">{sup.supplierName}</td>
                  <td className="py-2.5 pr-4 text-[#475569]">{sup.tier}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[#0F766E]">
                    {(sup.effectiveShare * 100).toFixed(0)}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{sup.leadTimeWeeks}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {sup.moq.toLocaleString('zh-CN')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {sup.maxCapacityPerMonth.toLocaleString('zh-CN')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {(sup.onTimeRate * 100).toFixed(0)}%
                  </td>
                  <td
                    className={`py-2.5 pl-3 text-right font-mono tabular-nums font-medium ${
                      sup.riskScore >= 70
                        ? 'text-[#BE123C]'
                        : sup.riskScore >= 45
                        ? 'text-[#B45309]'
                        : 'text-[#0F766E]'
                    }`}
                  >
                    {sup.riskScore} · {sup.riskScore >= 70 ? '高风险' : sup.riskScore >= 45 ? '中风险' : '低风险'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
