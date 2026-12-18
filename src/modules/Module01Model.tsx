import React, { useEffect, useMemo, useState } from 'react';
import { usePlanning } from '../context/PlanningContext';
import {
  KpiMetric,
  LabeledSlider,
  SectionHeader,
  SegmentedControl,
  formatCurrencyWan,
} from '../components/ui/Controls';
import { KatexMath } from '../components/ui/KatexMath';

type ModelDimension = 'balance' | 'smoothing' | 'service';

export const Module01Model: React.FC = () => {
  const { activeCase, effectiveDemand, activePlan } = usePlanning();
  const [modelDim, setModelDim] = useState<ModelDimension>('balance');

  // Peak demand month index for default 2D slice
  const peakMonthIdx = useMemo(() => {
    let maxIdx = 0;
    effectiveDemand.forEach((d, idx) => {
      if (d > effectiveDemand[maxIdx]) maxIdx = idx;
    });
    return maxIdx;
  }, [effectiveDemand]);

  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(peakMonthIdx);
  const [availInv, setAvailInv] = useState<number>(activeCase.initialInventory);
  const [regCost, setRegCost] = useState<number>(activeCase.costs.regularCost);
  const [otCost, setOtCost] = useState<number>(activeCase.costs.overtimeCost);

  useEffect(() => {
    setSelectedMonthIdx(peakMonthIdx);
    setAvailInv(activeCase.initialInventory);
    setRegCost(activeCase.costs.regularCost);
    setOtCost(activeCase.costs.overtimeCost);
  }, [activeCase.id, activeCase.initialInventory, activeCase.costs.regularCost, activeCase.costs.overtimeCost, peakMonthIdx]);

  const targetDemand = effectiveDemand[selectedMonthIdx] ?? activeCase.baseDemand[0];
  const regCap = activeCase.regularCapPerMonth;
  const otCap = activeCase.overtimeCapPerMonth;
  const subCap = activeCase.subcontractCapPerMonth;
  const netReq = Math.max(0, targetDemand - availInv);

  // Solve 2D slice: min regCost * P + otCost * O s.t. 0 <= P <= regCap, 0 <= O <= otCap, P + O >= netReq
  const opt2D = useMemo(() => {
    if (netReq <= 0) return { P: 0, O: 0, feasible: true, z: 0 };
    if (netReq > regCap + otCap) {
      return { P: regCap, O: otCap, feasible: false, z: regCap * regCost + otCap * otCost };
    }
    if (regCost <= otCost) {
      const P = Math.min(regCap, netReq);
      const O = Math.max(0, netReq - P);
      return { P, O, feasible: true, z: P * regCost + O * otCost };
    } else {
      const O = Math.min(otCap, netReq);
      const P = Math.max(0, netReq - O);
      return { P, O, feasible: true, z: P * regCost + O * otCost };
    }
  }, [netReq, regCap, otCap, regCost, otCost]);

  // SVG coordinates for 2D Feasible Region
  const svgW = 520;
  const svgH = 340;
  const padL = 56;
  const padR = 24;
  const padT = 24;
  const padB = 42;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const maxP = Math.max(regCap * 1.25, netReq * 1.1, 100);
  const maxO = Math.max(otCap * 1.6, netReq * 0.6, 100);

  const px = (p: number) => padL + (Math.min(maxP, Math.max(0, p)) / maxP) * plotW;
  const py = (o: number) => padT + plotH - (Math.min(maxO, Math.max(0, o)) / maxO) * plotH;

  // Compute feasible polygon vertices in P-O space: 0<=P<=regCap, 0<=O<=otCap, P+O>=netReq
  const feasiblePoly = useMemo(() => {
    const candidates: Array<[number, number]> = [
      [0, 0],
      [regCap, 0],
      [regCap, otCap],
      [0, otCap],
      [Math.min(regCap, netReq), Math.max(0, netReq - Math.min(regCap, netReq))],
      [Math.max(0, netReq - otCap), Math.min(otCap, netReq)],
    ];
    const valid = candidates.filter(
      ([p, o]) =>
        p >= -1e-6 &&
        p <= regCap + 1e-6 &&
        o >= -1e-6 &&
        o <= otCap + 1e-6 &&
        p + o >= netReq - 1e-6
    );
    if (valid.length < 3) return [];
    const cx = valid.reduce((s, v) => s + v[0], 0) / valid.length;
    const cy = valid.reduce((s, v) => s + v[1], 0) / valid.length;
    return valid
      .sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx))
      .map(([p, o]) => `${px(p)},${py(o)}`);
  }, [regCap, otCap, netReq, maxP, maxO]);

  const shadowPrice =
    netReq > regCap && netReq <= regCap + otCap ? Math.max(0, otCost - regCost) : 0;

  // Clip an iso-cost line (regCost * P + otCost * O = zVal) to plot bounds [0, maxP] x [0, maxO]
  const clipIsoCostLine = (zVal: number) => {
    if (regCost <= 0 || otCost <= 0 || zVal < 0) return null;
    const pts: Array<[number, number]> = [];
    const addIfValid = (p: number, o: number) => {
      if (p >= -1e-4 && p <= maxP + 1e-4 && o >= -1e-4 && o <= maxO + 1e-4) {
        const cp = Math.min(maxP, Math.max(0, p));
        const co = Math.min(maxO, Math.max(0, o));
        if (!pts.some(([ep, eo]) => Math.hypot(ep - cp, eo - co) < 1e-2)) {
          pts.push([cp, co]);
        }
      }
    };
    addIfValid(0, zVal / otCost);
    addIfValid(maxP, (zVal - regCost * maxP) / otCost);
    addIfValid(zVal / regCost, 0);
    addIfValid((zVal - otCost * maxO) / regCost, maxO);
    if (pts.length < 2) return null;
    return { p1: pts[0], p2: pts[1] };
  };

  const isoOptimalLine = opt2D.feasible && opt2D.z > 0 ? clipIsoCostLine(opt2D.z) : null;
  const isoContourHigh =
    opt2D.feasible && opt2D.z > 0 ? clipIsoCostLine(opt2D.z * 1.18) : null;
  const isoContourLow =
    opt2D.feasible && opt2D.z > 0 ? clipIsoCostLine(opt2D.z * 0.82) : null;
  const costSlopeRatio = regCost / Math.max(1, otCost);

  return (
    <div className="space-y-6">
      <SectionHeader
        index="01"
        title="供应链综合计划代数模型"
        subtitle="以线性规划（LP）构建多期产销存资源平衡框架，连接决策变量、供需平衡约束与影子价格边际分析。"
        rightSlot={
          <SegmentedControl
            ariaLabel="代数模型切片"
            value={modelDim}
            onChange={setModelDim}
            options={[
              { value: 'balance', label: '供需库存平衡式' },
              { value: 'smoothing', label: '产能平滑与雇佣' },
              { value: 'service', label: '产能边界与罚项' },
            ]}
          />
        }
      />

      {/* Top KPI summary for current active case */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label={
            <span>
              决策周期长度 <KatexMath math="T" />
            </span>
          }
          value={`${effectiveDemand.length} 期`}
          subtext={`当前案例：${activeCase.code}`}
        />
        <KpiMetric
          label="LP 连续决策变量"
          value={`${effectiveDemand.length * 7} 个`}
          subtext={<KatexMath math="P_t,\, O_t,\, S_t,\, I_t,\, B_t,\, H_t,\, F_t" />}
        />
        <KpiMetric
          label="约束方程规模"
          value={`${effectiveDemand.length * 5} 条`}
          subtext="流守恒 + 产能上界 + 产能平滑"
        />
        <KpiMetric
          label="全局最优总运营成本"
          value={formatCurrencyWan(activePlan.costBreakdown.totalOperating)}
          subtext={`订单满足率 ${(activePlan.fillRate * 100).toFixed(1)}%`}
          tone="teal"
        />
      </div>

      {/* Main Split: Algebraic Equations + 2D LP Geometric Visualizer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Structured Algebraic Formulation */}
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0F172A]">标准数学规划结构</h2>
            <p className="text-xs text-[#64748B]">
              索引集 <KatexMath math={`t \\in \\{1, 2, \\dots, ${effectiveDemand.length}\\}`} /> · 单位：{activeCase.unitLabel}
            </p>
          </div>

          <div className="space-y-3 text-xs leading-relaxed">
            {/* 1. Objective Function */}
            <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="font-semibold text-[#0F766E] mb-1.5">
                1. 目标函数：最小化全周期总运营成本
              </div>
              <KatexMath
                displayMode
                math="\min Z = \sum_{t=1}^{T} \left( c_{\text{reg}} P_t + c_{\text{ot}} O_t + c_{\text{sub}} S_t + c_{\text{inv}} I_t + c_{\text{back}} B_t + c_h H_t + c_f F_t \right)"
              />
              <div className="mt-2.5 pt-2.5 border-t border-[#E2E8F0]">
                <div className="text-[11px] font-medium text-[#64748B] mb-1.5">
                  当前成本系数（元/{activeCase.unitLabel}）
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1.5 text-[11px] text-[#334155]">
                  <KatexMath math={`c_{\\text{reg}} = ${activeCase.costs.regularCost}`} />
                  <KatexMath math={`c_{\\text{ot}} = ${activeCase.costs.overtimeCost}`} />
                  <KatexMath math={`c_{\\text{sub}} = ${activeCase.costs.subcontractCost}`} />
                  <KatexMath math={`c_{\\text{inv}} = ${activeCase.costs.holdingCost}`} />
                  <KatexMath math={`c_{\\text{back}} = ${activeCase.costs.backlogCost}`} />
                  <KatexMath math={`c_h = ${activeCase.costs.hireCost}`} />
                  <KatexMath math={`c_f = ${activeCase.costs.fireCost}`} />
                </div>
              </div>
            </div>

            {/* 2. Conditional Constraint Slice */}
            {modelDim === 'balance' && (
              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="font-semibold text-[#0369A1] mb-1.5">
                  2. 核心库存流守恒约束（每期必选）
                </div>
                <KatexMath
                  displayMode
                  math="(I_{t-1} - B_{t-1}) + P_t + O_t + S_t - I_t + B_t = D_t, \quad \forall t \in \{1, \dots, T\}"
                />
                <p className="mt-2 text-[#475569]">
                  期初净可用量 <KatexMath math="(I_{t-1} - B_{t-1})" /> 与正常班产出{' '}
                  <KatexMath math="P_t" />、加班产出 <KatexMath math="O_t" />、外协产出{' '}
                  <KatexMath math="S_t" /> 之和，须严格平衡当期市场需求{' '}
                  <KatexMath math="D_t" /> 与期末净库存 <KatexMath math="(I_t - B_t)" />。
                </p>
              </div>
            )}

            {modelDim === 'smoothing' && (
              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="font-semibold text-[#0369A1] mb-1.5">
                  2. 产能平滑与人力调整平衡
                </div>
                <KatexMath
                  displayMode
                  math="P_t - P_{t-1} = H_t - F_t, \quad H_t,\, F_t \ge 0"
                />
                <p className="mt-2 text-[#475569]">
                  通过扩班/招工增量 <KatexMath math="H_t" />（成本系数{' '}
                  <KatexMath math="c_h" />）与减班/裁员减量 <KatexMath math="F_t" />（成本系数{' '}
                  <KatexMath math="c_f" />）捕捉月度排产波动成本，抑制“追逐策略”带来的产线震荡。
                </p>
              </div>
            )}

            {modelDim === 'service' && (
              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="font-semibold text-[#0369A1] mb-1.5">
                  2. 产能边界与非负约束
                </div>
                <KatexMath
                  displayMode
                  math="0 \le P_t \le C_{\text{reg}}, \quad 0 \le O_t \le C_{\text{ot}}, \quad 0 \le S_t \le C_{\text{sub}}, \quad I_t,\, B_t \ge 0"
                />
                <p className="mt-2 text-[#475569]">
                  当需求超出当期内部产能上限时，模型在提前备库成本{' '}
                  <KatexMath math="c_{\text{inv}}" /> 与延交缺货罚损{' '}
                  <KatexMath math="c_{\text{back}}" /> 之间求取边际成本最小解。
                </p>
              </div>
            )}

            {/* 3. Capacity Bounds Strip */}
            <div className="grid grid-cols-3 gap-3 pt-1">
              <div className="p-3 rounded-lg border border-[#E2E8F0]">
                <div className="text-[#64748B]">
                  正常班上界 <KatexMath math="C_{\text{reg}}" />
                </div>
                <div className="mt-1 font-mono tabular-nums font-semibold text-[#0F172A]">
                  {regCap.toLocaleString('zh-CN')} {activeCase.unitLabel}/月
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[#E2E8F0]">
                <div className="text-[#64748B]">
                  加班弹性上界 <KatexMath math="C_{\text{ot}}" />
                </div>
                <div className="mt-1 font-mono tabular-nums font-semibold text-[#0F172A]">
                  {otCap.toLocaleString('zh-CN')} {activeCase.unitLabel}/月
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[#E2E8F0]">
                <div className="text-[#64748B]">
                  外协能力上界 <KatexMath math="C_{\text{sub}}" />
                </div>
                <div className="mt-1 font-mono tabular-nums font-semibold text-[#0F172A]">
                  {subCap.toLocaleString('zh-CN')} {activeCase.unitLabel}/月
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Interactive 2D Feasible Region & Shadow Price Sandbox */}
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">可行域与等成本线几何切面</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                单期二维规划：
                <KatexMath math={`\\min\\; ${regCost}P + ${otCost}O, \\quad P + O \\ge D_{\\text{net}}`} />
              </p>
            </div>
            <select
              aria-label="选择切片月份"
              value={selectedMonthIdx}
              onChange={(e) => setSelectedMonthIdx(Number(e.target.value))}
              className="text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5 font-medium text-[#0F172A]"
            >
              {effectiveDemand.map((d, i) => (
                <option key={i} value={i}>
                  {activeCase.months[i]} · 需求 {d}
                </option>
              ))}
            </select>
          </div>

          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto bg-[#FAFBFD] rounded-lg border border-[#E2E8F0]">
            {/* Axes */}
            <line x1={padL} y1={padT + plotH} x2={svgW - padR} y2={padT + plotH} stroke="#64748B" strokeWidth={1.2} />
            <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#64748B" strokeWidth={1.2} />

            {/* Capacity box lines */}
            <line x1={px(regCap)} y1={padT} x2={px(regCap)} y2={padT + plotH} stroke="#0369A1" strokeDasharray="4 3" strokeWidth={1.5} />
            <text x={px(regCap) - 4} y={padT + 14} textAnchor="end" className="fill-[#0369A1] text-[10px] font-mono">
              C<tspan baselineShift="sub" fontSize="8">reg</tspan>={regCap}
            </text>

            <line x1={padL} y1={py(otCap)} x2={svgW - padR} y2={py(otCap)} stroke="#0369A1" strokeDasharray="4 3" strokeWidth={1.5} />
            <text x={svgW - padR - 4} y={py(otCap) - 5} textAnchor="end" className="fill-[#0369A1] text-[10px] font-mono">
              C<tspan baselineShift="sub" fontSize="8">ot</tspan>={otCap}
            </text>

            {/* Feasible Region Polygon */}
            {feasiblePoly.length >= 3 && (
              <polygon
                points={feasiblePoly.join(' ')}
                fill="#0F766E"
                fillOpacity={0.14}
                stroke="#0F766E"
                strokeWidth={1.5}
              />
            )}

            {/* Demand Constraint Line P + O = netReq */}
            <line
              x1={px(Math.min(maxP, netReq))}
              y1={py(Math.max(0, netReq - Math.min(maxP, netReq)))}
              x2={px(Math.max(0, netReq - Math.min(maxO, netReq)))}
              y2={py(Math.min(maxO, netReq))}
              stroke="#B45309"
              strokeWidth={2}
            />

            {/* Parallel Iso-Cost Contour Guides */}
            {isoContourLow && (
              <line
                x1={px(isoContourLow.p1[0])}
                y1={py(isoContourLow.p1[1])}
                x2={px(isoContourLow.p2[0])}
                y2={py(isoContourLow.p2[1])}
                stroke="#6366F1"
                strokeOpacity={0.28}
                strokeDasharray="3 3"
                strokeWidth={1.2}
              />
            )}
            {isoContourHigh && (
              <line
                x1={px(isoContourHigh.p1[0])}
                y1={py(isoContourHigh.p1[1])}
                x2={px(isoContourHigh.p2[0])}
                y2={py(isoContourHigh.p2[1])}
                stroke="#6366F1"
                strokeOpacity={0.28}
                strokeDasharray="3 3"
                strokeWidth={1.2}
              />
            )}

            {/* Tangent Iso-Cost Line at Optimal Vertex */}
            {isoOptimalLine && (
              <line
                x1={px(isoOptimalLine.p1[0])}
                y1={py(isoOptimalLine.p1[1])}
                x2={px(isoOptimalLine.p2[0])}
                y2={py(isoOptimalLine.p2[1])}
                stroke="#4F46E5"
                strokeDasharray="6 4"
                strokeWidth={1.9}
              />
            )}

            {/* Optimal Vertex */}
            {opt2D.feasible && (
              <g>
                <circle cx={px(opt2D.P)} cy={py(opt2D.O)} r={5.5} fill="#0F766E" stroke="#FFFFFF" strokeWidth={2} />
                <text
                  x={Math.min(svgW - 125, px(opt2D.P) + 8)}
                  y={Math.max(padT + 16, py(opt2D.O) - 8)}
                  className="fill-[#0F172A] text-[11px] font-mono font-semibold"
                >
                  最优解 ({opt2D.P}, {opt2D.O})
                </text>
              </g>
            )}

            <text x={svgW / 2} y={svgH - 10} textAnchor="middle" className="fill-[#475569] text-[11px]">
              正常班产量 P ({activeCase.unitLabel})
            </text>
            <text
              x={16}
              y={svgH / 2}
              textAnchor="middle"
              transform={`rotate(-90 16 ${svgH / 2})`}
              className="fill-[#475569] text-[11px]"
            >
              加班产量 O
            </text>
          </svg>

          {/* Compact Geometric Legend & Slope Regime Indicator */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2.5 rounded-[2px] bg-[#0F766E]/25 border border-[#0F766E]" />
                <span>可行域</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-[#B45309]" />
                <span>需求约束线</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-dashed border-[#4F46E5]" />
                <span>
                  等成本切线 <KatexMath math={`(k=-${costSlopeRatio.toFixed(2)})`} />
                </span>
              </span>
            </div>
            <span className={`font-medium ${regCost > otCost ? 'text-[#B45309]' : 'text-[#0F766E]'}`}>
              {regCost > otCost ? '成本倒挂：顶点切换至优先加班' : '正常工况：优先满载正常班'}
            </span>
          </div>

          {/* Interactive Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <LabeledSlider
              label="期初可用库存"
              value={availInv}
              min={0}
              max={Math.round(targetDemand * 0.8)}
              step={50}
              unit={activeCase.unitLabel}
              onChange={setAvailInv}
            />
            <LabeledSlider
              label="正常单位成本"
              value={regCost}
              min={Math.round(activeCase.costs.regularCost * 0.5)}
              max={Math.round(activeCase.costs.regularCost * 1.8)}
              step={20}
              unit="元"
              onChange={setRegCost}
            />
            <LabeledSlider
              label="加班单位成本"
              value={otCost}
              min={Math.round(activeCase.costs.overtimeCost * 0.6)}
              max={Math.round(activeCase.costs.overtimeCost * 1.8)}
              step={20}
              unit="元"
              onChange={setOtCost}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E2E8F0] text-xs">
            <div className="text-[#475569] flex flex-wrap items-center gap-2">
              <KatexMath math={`D_{\\text{net}} = ${netReq}`} />
              <span className="text-[#CBD5E1]">·</span>
              {opt2D.feasible ? (
                <span className="text-[#0F766E] font-medium">
                  可行最优 <KatexMath math={`(P^*, O^*) = (${opt2D.P},\\, ${opt2D.O})`} /> · 单期成本{' '}
                  {formatCurrencyWan(opt2D.z)}
                </span>
              ) : (
                <span className="text-[#BE123C] font-medium">
                  超出正常+加班上限，需启用外协或允许缺货
                </span>
              )}
            </div>
            <div className="text-[#64748B] tabular-nums">
              <KatexMath math="C_{\text{reg}}" /> 影子价格：
              <KatexMath math={`\\lambda = ${shadowPrice}`} /> 元/{activeCase.unitLabel}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
