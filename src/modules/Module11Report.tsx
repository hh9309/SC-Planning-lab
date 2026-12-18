import React, { useEffect, useMemo, useState } from 'react';
import { Database, Download, FileText, Printer } from 'lucide-react';
import { INDUSTRY_CASES } from '../data/cases';
import { usePlanning } from '../context/PlanningContext';
import { solvePlanningProblem } from '../engine/lpSolver';
import { KpiMetric, SectionHeader, SegmentedControl, formatCurrencyWan } from '../components/ui/Controls';
import { ModuleId } from '../types/planning';

const KNOWLEDGE_TIERS: Array<{
  tier: string;
  desc: string;
  modules: Array<{ id: ModuleId; name: string; takeaway: string }>;
}> = [
  {
    tier: '第一层：理论与案例基础',
    desc: '构建多周期库存流量守恒、产能边界与目标成本的数学规划基石，并结合六大行业典型场景理解供需特征。',
    modules: [
      { id: '01-model', name: '01 供应链综合计划代数模型', takeaway: '掌握决策变量、平衡约束及影子价格的经济含义' },
      { id: '02-cases', name: '02 六大实战案例库', takeaway: '识别强季节、长交期、短保冷链与产能刚性等行业差异' },
    ],
  },
  {
    tier: '第二层：需求感知与供应协同',
    desc: '向上承接市场需求预测与产品族结构，向下拆解采购寻源比例、前置期偏移与供应风险平衡。',
    modules: [
      { id: '03-demand', name: '03 市场需求与销售计划', takeaway: '运用统计基准拟合与促销脉冲切片评估需求变异系数' },
      { id: '04-supply', name: '04 供应计划与采购协同', takeaway: '平衡单源成本优势与双源弹性韧性、把控长交期物料' },
    ],
  },
  {
    tier: '第三层：生产平衡与库存策略',
    desc: '在既定产线约束下协调正常班、加班与外协产出，并科学设定安全库存缓冲与补货触发机制。',
    modules: [
      { id: '05-production', name: '05 生产计划与产能平衡', takeaway: '对比追逐、均衡、混合与LP最优策略并校验RCCP负荷' },
      { id: '06-inventory', name: '06 库存目标与补货计划', takeaway: '依据ABC-XYZ分类计算EOQ、服务水平Z值与再订货点' },
    ],
  },
  {
    tier: '第四层：产销协同与动态优化',
    desc: '打通销售、制造、采购、财务的跨部门S&OP共识，应对滚动周期扰动与多情景不确定性冲击。',
    modules: [
      { id: '07-sop', name: '07 销售与运营计划（S&OP）', takeaway: '利用削峰填谷与价格杠杆实现产销一体化利润最优' },
      { id: '08-rolling', name: '08 滚动计划与动态调整', takeaway: '设置冻结/缓冲/灵活时间栅栏控制计划抖动率' },
      { id: '09-scenarios', name: '09 多情景计划仿真与优化', takeaway: '构建成本-服务水平帕累托前沿识别占优抗压策略' },
    ],
  },
  {
    tier: '第五层：模型求解与智能决策',
    desc: '将运筹优化代码实现与AI智能诊断深度融合，沉淀标准化的综合计划实验报告与决策闭环。',
    modules: [
      { id: '10-python-ai', name: '10 Python计划求解与AI智能诊断', takeaway: '生成可执行PuLP/SciPy代码并获得AI瓶颈诊断结论' },
      { id: '11-report', name: '11 知识导引与报告导出', takeaway: '结构化复盘实验主线并导出完整定量成果文档' },
    ],
  },
];

export const Module11Report: React.FC = () => {
  const {
    activeCase,
    selectCase,
    activePlan,
    lpOptimalPlan,
    chasePlan,
    levelPlan,
    effectiveDemand,
    effectiveMonths,
    aiDiagnosis,
    setActiveModule,
    completedModules,
  } = usePlanning();

  const [selectedTierIdx, setSelectedTierIdx] = useState<'all' | '0' | '1' | '2' | '3' | '4'>('all');
  const [slicedCaseId, setSlicedCaseId] = useState<string>(activeCase.id);
  const [reportPreviewOpen, setReportPreviewOpen] = useState<boolean>(true);

  useEffect(() => {
    setSlicedCaseId(activeCase.id);
  }, [activeCase.id]);

  const targetCase = useMemo(
    () => INDUSTRY_CASES.find((c) => c.id === slicedCaseId) ?? activeCase,
    [slicedCaseId, activeCase]
  );

  const isGlobalActive = targetCase.id === activeCase.id;

  const caseDemand = useMemo(
    () => (isGlobalActive ? effectiveDemand : targetCase.baseDemand),
    [isGlobalActive, effectiveDemand, targetCase]
  );

  const caseMonths = useMemo(
    () => (isGlobalActive ? effectiveMonths : targetCase.months),
    [isGlobalActive, effectiveMonths, targetCase]
  );

  const targetLpPlan = useMemo(
    () =>
      isGlobalActive
        ? lpOptimalPlan
        : solvePlanningProblem({
            caseData: targetCase,
            demand: caseDemand,
            months: caseMonths,
            strategy: 'lp_optimal',
          }),
    [isGlobalActive, lpOptimalPlan, targetCase, caseDemand, caseMonths]
  );

  const targetChasePlan = useMemo(
    () =>
      isGlobalActive
        ? chasePlan
        : solvePlanningProblem({
            caseData: targetCase,
            demand: caseDemand,
            months: caseMonths,
            strategy: 'chase',
          }),
    [isGlobalActive, chasePlan, targetCase, caseDemand, caseMonths]
  );

  const targetLevelPlan = useMemo(
    () =>
      isGlobalActive
        ? levelPlan
        : solvePlanningProblem({
            caseData: targetCase,
            demand: caseDemand,
            months: caseMonths,
            strategy: 'level',
          }),
    [isGlobalActive, levelPlan, targetCase, caseDemand, caseMonths]
  );

  const displayPlan = isGlobalActive ? activePlan : targetLpPlan;

  const visibleTiers =
    selectedTierIdx === 'all' ? KNOWLEDGE_TIERS : [KNOWLEDGE_TIERS[Number(selectedTierIdx)]];

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Download Raw Data CSV for the sliced case
  const handleDownloadRawCsv = () => {
    const lines: string[] = [
      `# 案例原始数据集,${targetCase.code},${targetCase.name},${targetCase.industry}`,
      `# 计量单位,${targetCase.unitLabel},期初库存,${targetCase.initialInventory},安全库存天数,${targetCase.safetyStockDays}`,
      '',
      '【1. 月度原始需求与全局产能参数】',
      ['月份', `基准需求(${targetCase.unitLabel})`, '正常班月产能', '加班月上限', '外协月上限'].join(','),
      ...targetCase.months.map((m, idx) =>
        [
          m,
          targetCase.baseDemand[idx],
          targetCase.regularCapPerMonth,
          targetCase.overtimeCapPerMonth,
          targetCase.subcontractCapPerMonth,
        ].join(',')
      ),
      '',
      '【2. 单位成本参数(元)】',
      ['销售单价', '物料采购', '正常班制造', '加班制造', '外协代工', '库存持有/月', '缺货罚金/月', '增产调整', '减产调整', '单次订货成本'].join(','),
      [
        targetCase.costs.unitPrice,
        targetCase.costs.materialCost,
        targetCase.costs.regularCost,
        targetCase.costs.overtimeCost,
        targetCase.costs.subcontractCost,
        targetCase.costs.holdingCost,
        targetCase.costs.backlogCost,
        targetCase.costs.hireCost,
        targetCase.costs.fireCost,
        targetCase.costs.orderingCost,
      ].join(','),
      '',
      '【3. 产品族结构】',
      ['产品族名称', '销量占比', '单价(元)', '单位毛利(元)', '年增长率', '波动率CV'].join(','),
      ...targetCase.productFamilies.map((f) =>
        [f.name, `${(f.share * 100).toFixed(0)}%`, f.unitPrice, f.unitMargin, `${(f.growthRate * 100).toFixed(0)}%`, f.demandVolatility].join(',')
      ),
      '',
      '【4. 关键物料供应商档案】',
      ['物料组', '供应商名称', '层级', '交期(周)', 'MOQ', '单价(元)', '月供上限', '准时率', '风险分', '基准配额'].join(','),
      ...targetCase.suppliers.map((s) =>
        [
          s.materialGroup,
          s.supplierName,
          s.tier,
          s.leadTimeWeeks,
          s.moq,
          s.unitCost,
          s.maxCapacityPerMonth,
          `${(s.onTimeRate * 100).toFixed(0)}%`,
          s.riskScore,
          `${(s.defaultShare * 100).toFixed(0)}%`,
        ].join(',')
      ),
      '',
      '【5. 产线能力配置】',
      ['产线名称', '正常月产能', '加班月上限', '换模工时(h)', '综合效率'].join(','),
      ...targetCase.lines.map((l) =>
        [l.name, l.monthlyRegularCap, l.monthlyOvertimeCap, l.changeoverHours, `${(l.efficiency * 100).toFixed(0)}%`].join(',')
      ),
    ];

    triggerDownload('\uFEFF' + lines.join('\n'), `${targetCase.code}_${targetCase.id}_原始数据.csv`, 'text/csv;charset=utf-8');
  };

  // Download Raw Data JSON for the sliced case
  const handleDownloadRawJson = () => {
    triggerDownload(
      JSON.stringify(targetCase, null, 2),
      `${targetCase.code}_${targetCase.id}_raw.json`,
      'application/json;charset=utf-8'
    );
  };

  // Download 6-part Markdown Report for the sliced case
  const handleExportMarkdown = () => {
    const minDem = Math.min(...caseDemand);
    const maxDem = Math.max(...caseDemand);
    const chaseDiff = targetChasePlan.costBreakdown.totalOperating - targetLpPlan.costBreakdown.totalOperating;
    const levelDiff = targetLevelPlan.costBreakdown.totalOperating - targetLpPlan.costBreakdown.totalOperating;

    const lines: string[] = [
      `# 供应链综合计划实验报告 — ${targetCase.name} (${targetCase.code})`,
      '',
      `> 所属行业：${targetCase.industry} · 计划周期：${caseDemand.length} 个月 · 计量单位：${targetCase.unitLabel}`,
      '',
      '## 一、案例背景与计划约束概述',
      `- 业务概况：${targetCase.summary}`,
      `- 核心挑战：${targetCase.keyChallenge}`,
      `- 初始参数：期初库存 ${targetCase.initialInventory} ${targetCase.unitLabel}，安全库存覆盖 ${targetCase.safetyStockDays} 天，正常班产能 ${targetCase.regularCapPerMonth} ${targetCase.unitLabel}/月。`,
      '',
      '## 二、市场需求分布与产品族结构',
      `- 周期总需求：${displayPlan.totalDemand.toLocaleString('zh-CN')} ${targetCase.unitLabel}（月均 ${Math.round(displayPlan.totalDemand / caseDemand.length).toLocaleString('zh-CN')}，峰谷区间 ${minDem}–${maxDem}，峰谷比 ${(maxDem / Math.max(1, minDem)).toFixed(2)}x）。`,
      ...targetCase.productFamilies.map(
        (f) => `- ${f.name}：占比 ${(f.share * 100).toFixed(0)}%，单价 ${f.unitPrice} 元，单位毛利 ${f.unitMargin} 元，波动率 CV=${f.demandVolatility}`
      ),
      '',
      '## 三、关键物料供应与采购协同档案',
      ...targetCase.suppliers.map(
        (s) =>
          `- [${s.tier}] ${s.materialGroup}（${s.supplierName}）：交期 ${s.leadTimeWeeks} 周，MOQ ${s.moq}，月产能 ${s.maxCapacityPerMonth}，准时率 ${(s.onTimeRate * 100).toFixed(0)}%，风险分 ${s.riskScore}/100`
      ),
      '',
      '## 四、生产产能与成本结构测算',
      `- 总营业收入：${Math.round(displayPlan.revenue).toLocaleString('zh-CN')} 元`,
      `- 全周期总运营成本：${Math.round(displayPlan.costBreakdown.totalOperating).toLocaleString('zh-CN')} 元（正常制造 ${Math.round(displayPlan.costBreakdown.regular).toLocaleString('zh-CN')} 元，加班外协 ${Math.round(displayPlan.costBreakdown.overtime + displayPlan.costBreakdown.subcontract).toLocaleString('zh-CN')} 元，库存及缺货平滑 ${Math.round(displayPlan.costBreakdown.holding + displayPlan.costBreakdown.backlog + displayPlan.costBreakdown.smoothing).toLocaleString('zh-CN')} 元）`,
      `- 供应链毛利：${Math.round(displayPlan.grossProfit).toLocaleString('zh-CN')} 元（毛利率 ${(displayPlan.grossMargin * 100).toFixed(1)}%）`,
      '',
      '## 五、多期综合计划产销存明细',
      '| 月份 | 市场需求 | 正常产出 | 加班产出 | 外协产出 | 期末库存 | 缺货延交 | 正常负荷率 |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...displayPlan.periods.map(
        (p) =>
          `| ${p.monthLabel} | ${p.demand} | ${p.regularProd} | ${p.overtimeProd} | ${p.subcontractProd} | ${p.endingInventory} | ${p.backlog} | ${(p.regularUtilization * 100).toFixed(1)}% |`
      ),
      '',
      '## 六、策略对比与 S&OP 协同决策结论',
      `- LP 数学最优运营成本：${Math.round(targetLpPlan.costBreakdown.totalOperating).toLocaleString('zh-CN')} 元（满足率 ${(targetLpPlan.fillRate * 100).toFixed(1)}%）`,
      `- 对比追逐策略（Chase）：LP 最优可节约运营成本 ${Math.round(chaseDiff).toLocaleString('zh-CN')} 元`,
      `- 对比均衡策略（Level）：LP 最优可节约运营成本 ${Math.round(levelDiff).toLocaleString('zh-CN')} 元`,
    ];

    if (isGlobalActive && aiDiagnosis) {
      lines.push('', `### AI 智能诊断补充`, `- 健康度定性：${aiDiagnosis.healthAssessment}`, `- 摘要：${aiDiagnosis.executiveSummary}`);
      aiDiagnosis.sopRecommendations.forEach((r) => lines.push(`- 协同建议：${r}`));
    }

    triggerDownload(lines.join('\n'), `SCPS_六部综合报告_${targetCase.code}.md`, 'text/markdown;charset=utf-8');
  };

  const chaseSavings = targetChasePlan.costBreakdown.totalOperating - targetLpPlan.costBreakdown.totalOperating;
  const levelSavings = targetLevelPlan.costBreakdown.totalOperating - targetLpPlan.costBreakdown.totalOperating;
  const peakDem = Math.max(...caseDemand);
  const troughDem = Math.min(...caseDemand);

  return (
    <div className="space-y-6">
      <SectionHeader
        index="11"
        title="知识导引与报告导出"
        subtitle="梳理五层供应链综合计划知识主线，按六大实战案例切片下载原始数据集，并在线预览及导出结构化六部分综合实验报告。"
        rightSlot={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出6部分报告 (.md)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>打印 / 存为 PDF</span>
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric label="当前报告案例切片" value={targetCase.code} subtext={targetCase.name} tone="teal" />
        <KpiMetric label="已探索实验模块" value={`${completedModules.length} / 11`} subtext="覆盖五层综合计划体系" />
        <KpiMetric
          label="LP 最优总运营成本"
          value={formatCurrencyWan(targetLpPlan.costBreakdown.totalOperating)}
          subtext={`毛利率 ${(displayPlan.grossMargin * 100).toFixed(1)}%`}
        />
        <KpiMetric
          label="订单交付满足率"
          value={`${(displayPlan.fillRate * 100).toFixed(1)}%`}
          subtext={`正常平均负荷 ${(displayPlan.avgUtilization * 100).toFixed(1)}%`}
          tone="teal"
        />
      </div>

      {/* Knowledge Architecture Slicer & Map */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">供应链综合计划五层知识体系导引</h2>
            <p className="text-xs text-[#64748B]">点击任意模块可直接跳转复盘并调整参数</p>
          </div>
          <SegmentedControl
            ariaLabel="知识层次切片"
            value={selectedTierIdx}
            onChange={setSelectedTierIdx}
            options={[
              { value: 'all', label: '全部五层' },
              { value: '0', label: '1 理论案例' },
              { value: '1', label: '2 需求供应' },
              { value: '2', label: '3 生产库存' },
              { value: '3', label: '4 协同优化' },
              { value: '4', label: '5 求解决策' },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleTiers.map((t) => (
            <div key={t.tier} className="p-4 rounded-xl bg-[#FAFBFD] border border-[#E2E8F0] space-y-2.5">
              <div className="text-xs font-semibold text-[#0F766E]">{t.tier}</div>
              <p className="text-xs text-[#475569] leading-relaxed">{t.desc}</p>
              <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
                {t.modules.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActiveModule(m.id)}
                    className="w-full text-left p-2 rounded-lg bg-white border border-[#E2E8F0] hover:border-[#0F766E] transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-[#0F172A] flex items-center justify-between">
                      <span>{m.name}</span>
                      <span className="text-[11px] text-[#0F766E]">
                        {completedModules.includes(m.id) ? '已探索' : '进入 →'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#64748B]">{m.takeaway}</div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Six-Case Slicer + Raw Data Downloads */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A] flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[#0F766E]" />
              <span>六大案例切片与原始数据下载</span>
            </h2>
            <p className="text-xs text-[#64748B]">
              自由切换六大行业实战案例，下载完整原始需求/BOM/产线/成本数据包，并即时预览对应六部分实验报告
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadRawCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-[#FAFBFD] text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0F766E]" />
              <span>下载原始数据 (.csv)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadRawJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-[#FAFBFD] text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0369A1]" />
              <span>下载原始数据包 (.json)</span>
            </button>
            {!isGlobalActive && (
              <button
                type="button"
                onClick={() => selectCase(targetCase.id)}
                className="px-3 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] cursor-pointer"
              >
                载入至全局沙盘
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {INDUSTRY_CASES.map((c) => {
            const active = c.id === targetCase.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSlicedCaseId(c.id)}
                className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-[#0F766E]/8 border-[#0F766E] text-[#0F172A]'
                    : 'bg-[#FAFBFD] border-[#E2E8F0] text-[#475569] hover:border-[#94A3B8]'
                }`}
              >
                <div className="text-[11px] font-mono text-[#0F766E] font-medium">{c.code}</div>
                <div className="mt-0.5 text-xs font-semibold truncate">{c.name}</div>
                <div className="mt-0.5 text-[10.5px] text-[#64748B] truncate">{c.industry}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 6-Part Structured Report Preview */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
          <div>
            <div className="text-xs font-medium text-[#0F766E] flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              <span>实验成果报告在线预览 · 共 6 个核心部分</span>
            </div>
            <h2 className="mt-0.5 text-lg font-semibold text-[#0F172A]">
              {targetCase.code} · {targetCase.name}综合计划分析报告
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setReportPreviewOpen((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer no-print"
          >
            {reportPreviewOpen ? '收起报告正文' : '展开报告正文'}
          </button>
        </div>

        {reportPreviewOpen && (
          <div className="space-y-6 text-xs leading-relaxed">
            {/* Part 1 */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-[#0F172A]">一、案例背景与计划约束概述</h3>
              <p className="text-[#334155]">{targetCase.summary}</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">核心痛点与约束</div>
                  <div className="mt-1 text-[#0F172A]">{targetCase.keyChallenge}</div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">库存与安全边界</div>
                  <div className="mt-1 font-mono tabular-nums text-[#0F172A]">
                    期初 {targetCase.initialInventory} {targetCase.unitLabel} · 安全覆盖 {targetCase.safetyStockDays} 天
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">产线月度能力结构</div>
                  <div className="mt-1 font-mono tabular-nums text-[#0F172A]">
                    正常 {targetCase.regularCapPerMonth} · 加班 {targetCase.overtimeCapPerMonth} · 外协 {targetCase.subcontractCapPerMonth}
                  </div>
                </div>
              </div>
            </section>

            {/* Part 2 */}
            <section className="space-y-2 pt-4 border-t border-[#F1F5F9]">
              <h3 className="text-sm font-semibold text-[#0F172A]">二、市场需求分布与产品族结构</h3>
              <p className="text-[#475569]">
                周期总需求 <strong className="font-mono text-[#0F172A]">{displayPlan.totalDemand.toLocaleString('zh-CN')}</strong> {targetCase.unitLabel}，
                谷值 <span className="font-mono">{troughDem}</span> 至峰值 <span className="font-mono">{peakDem}</span>，峰谷比{' '}
                <span className="font-mono font-semibold text-[#0F766E]">{(peakDem / Math.max(1, troughDem)).toFixed(2)}x</span>。
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {targetCase.productFamilies.map((f) => (
                  <div key={f.id} className="p-3 rounded-lg border border-[#E2E8F0]">
                    <div className="font-medium text-[#0F172A]">{f.name}</div>
                    <div className="mt-1 text-[#475569] font-mono tabular-nums">
                      占比 {(f.share * 100).toFixed(0)}% · 均价 {f.unitPrice}元 · 毛利 {f.unitMargin}元
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Part 3 */}
            <section className="space-y-2 pt-4 border-t border-[#F1F5F9]">
              <h3 className="text-sm font-semibold text-[#0F172A]">三、关键物料供应与采购协同档案</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                      <th className="py-2 pr-3 text-left font-medium">物料组</th>
                      <th className="py-2 pr-3 text-left font-medium">供应商</th>
                      <th className="py-2 px-2 text-left font-medium">层级</th>
                      <th className="py-2 px-2 text-right font-medium">交期(周)</th>
                      <th className="py-2 px-2 text-right font-medium">月供上限</th>
                      <th className="py-2 px-2 text-right font-medium">准时率</th>
                      <th className="py-2 pl-2 text-right font-medium">风险分</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {targetCase.suppliers.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2 pr-3 font-medium text-[#0F172A]">{s.materialGroup}</td>
                        <td className="py-2 pr-3 text-[#334155]">{s.supplierName}</td>
                        <td className="py-2 px-2 text-[#475569]">{s.tier}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{s.leadTimeWeeks}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{s.maxCapacityPerMonth}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{(s.onTimeRate * 100).toFixed(0)}%</td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums">{s.riskScore}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Part 4 */}
            <section className="space-y-2 pt-4 border-t border-[#F1F5F9]">
              <h3 className="text-sm font-semibold text-[#0F172A]">四、生产产线能力与成本结构测算</h3>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">预计营业收入</div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#0F172A]">
                    {formatCurrencyWan(displayPlan.revenue)}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">正常制造成本</div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#0F766E]">
                    {formatCurrencyWan(displayPlan.costBreakdown.regular)}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">加班与外协溢价</div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#B45309]">
                    {formatCurrencyWan(displayPlan.costBreakdown.overtime + displayPlan.costBreakdown.subcontract)}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">供应链净毛利</div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#0F766E]">
                    {formatCurrencyWan(displayPlan.grossProfit)} ({(displayPlan.grossMargin * 100).toFixed(1)}%)
                  </div>
                </div>
              </div>
            </section>

            {/* Part 5 */}
            <section className="space-y-2 pt-4 border-t border-[#F1F5F9]">
              <h3 className="text-sm font-semibold text-[#0F172A]">五、多期综合计划产销存明细</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                      <th className="py-2 pr-3 text-left font-medium">月份</th>
                      <th className="py-2 px-2 text-right font-medium">市场需求</th>
                      <th className="py-2 px-2 text-right font-medium">正常产出</th>
                      <th className="py-2 px-2 text-right font-medium">加班产出</th>
                      <th className="py-2 px-2 text-right font-medium">外协产出</th>
                      <th className="py-2 px-2 text-right font-medium">期末库存</th>
                      <th className="py-2 px-2 text-right font-medium">缺货延交</th>
                      <th className="py-2 pl-2 text-right font-medium">正常负荷率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {displayPlan.periods.map((p) => (
                      <tr key={p.monthIndex}>
                        <td className="py-2 pr-3 font-medium text-[#0F172A]">{p.monthLabel}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{p.demand}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{p.regularProd}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{p.overtimeProd}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{p.subcontractProd}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{p.endingInventory}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{p.backlog}</td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums">
                          {(p.regularUtilization * 100).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Part 6 */}
            <section className="space-y-2.5 pt-4 border-t border-[#F1F5F9]">
              <h3 className="text-sm font-semibold text-[#0F172A]">六、策略对比与 S&amp;OP 协同决策结论</h3>
              <div className="p-4 rounded-lg bg-[#FAFBFD] border border-[#E2E8F0] space-y-2 text-[#334155]">
                <p>
                  <strong>1. 策略量化对比：</strong> 在当前约束下，LP 数学最优方案运营成本为{' '}
                  <span className="font-mono font-semibold text-[#0F766E]">
                    {formatCurrencyWan(targetLpPlan.costBreakdown.totalOperating)}
                  </span>
                  （满足率 {(targetLpPlan.fillRate * 100).toFixed(1)}%），相比单纯「追逐策略」节约{' '}
                  <span className="font-mono font-semibold text-[#0F172A]">{formatCurrencyWan(chaseSavings)}</span>，
                  相比单纯「均衡策略」节约{' '}
                  <span className="font-mono font-semibold text-[#0F172A]">{formatCurrencyWan(levelSavings)}</span>。
                </p>
                <p>
                  <strong>2. 产销协同建议：</strong> 建议针对峰值需求提前 1–2 个月利用正常班富裕产能建立缓冲库存，并结合高风险/长交期物料的双源弹性配额锁定采购前置期。
                </p>
                {isGlobalActive && aiDiagnosis && (
                  <p>
                    <strong>3. AI 智能诊断结论：</strong> {aiDiagnosis.healthAssessment} — {aiDiagnosis.executiveSummary}
                  </p>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
