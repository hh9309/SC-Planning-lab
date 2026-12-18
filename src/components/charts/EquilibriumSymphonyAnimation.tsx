import React, { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { SegmentedControl } from '../ui/Controls';
import { PlanSummary } from '../../types/planning';

type AnimationScenarioKey = 'base' | 'surge' | 'crunch' | 'expand';

interface ScenarioSnapshot {
  id: AnimationScenarioKey;
  label: string;
  color: string;
  plan: PlanSummary;
}

export const EquilibriumSymphonyAnimation: React.FC<{
  scenarios: ScenarioSnapshot[];
  surgePct: number;
  crunchPct: number;
  expandPct: number;
  unitLabel: string;
}> = ({ scenarios, surgePct, crunchPct, expandPct, unitLabel }) => {
  const [selectedKey, setSelectedKey] = useState<AnimationScenarioKey>('base');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [phase, setPhase] = useState<number>(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !isPlaying) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      setPhase((prev) => (prev + dt * 1.15) % (Math.PI * 200));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const activeScenario = scenarios.find((s) => s.id === selectedKey) ?? scenarios[0];
  const periods = activeScenario.plan.periods;
  const periodCount = Math.max(1, periods.length);

  // Sweep smoothly through months 0..periodCount-1
  const floatMonth = ((phase * 0.65) % periodCount + periodCount) % periodCount;
  const monthIdx = Math.floor(floatMonth);
  const currPeriod = periods[monthIdx] ?? periods[0];

  // Calculate normalized dynamics for the animation geometry
  const maxDem = Math.max(1, ...periods.map((p) => p.demand));
  const demandRatio = currPeriod ? currPeriod.demand / maxDem : 0.7;
  const prodRatio = currPeriod ? currPeriod.totalProd / maxDem : 0.7;
  const invRatio = currPeriod
    ? Math.min(1, currPeriod.endingInventory / Math.max(1, activeScenario.plan.avgInventory * 1.8))
    : 0.5;
  const otSubShare = currPeriod
    ? (currPeriod.overtimeProd + currPeriod.subcontractProd) / Math.max(1, currPeriod.totalProd)
    : 0;

  // Balance beam tilt angle (degrees): settles near 0 under balanced LP, tilts subtly when stressed
  const stressFactor =
    selectedKey === 'surge'
      ? 1.15
      : selectedKey === 'crunch'
      ? -1.25
      : selectedKey === 'expand'
      ? 0.45
      : 0.6;
  const beamTilt =
    Math.sin(phase * 1.2) * (selectedKey === 'base' ? 2.2 : 5.5) +
    (demandRatio - prodRatio) * 14 * stressFactor;
  const clampedTilt = Math.max(-11, Math.min(11, beamTilt));

  // Build smooth demand wave path on left field (x: 24 -> 260)
  const wavePoints: string[] = [];
  const waveSamples = 28;
  const amp =
    selectedKey === 'surge'
      ? 28 + (surgePct / 50) * 14
      : selectedKey === 'crunch'
      ? 22
      : 18;
  for (let i = 0; i <= waveSamples; i++) {
    const t = i / waveSamples;
    const x = 28 + t * 224;
    const y =
      128 +
      Math.sin(t * Math.PI * 3.2 - phase * 1.6) * amp * (0.55 + t * 0.45) +
      Math.cos(t * Math.PI * 1.6 - phase * 0.9) * 8;
    wavePoints.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  const wavePathD = wavePoints.join(' ');

  // Build damped equilibrium wave path on right field (x: 520 -> 752)
  const smoothPoints: string[] = [];
  const dampedAmp =
    selectedKey === 'base'
      ? 6
      : selectedKey === 'expand'
      ? 5
      : selectedKey === 'surge'
      ? 11
      : 13;
  for (let i = 0; i <= waveSamples; i++) {
    const t = i / waveSamples;
    const x = 524 + t * 224;
    const y =
      128 +
      Math.sin(t * Math.PI * 2.5 - phase * 1.2) * dampedAmp * (1 - t * 0.45);
    smoothPoints.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  const smoothPathD = smoothPoints.join(' ');

  // Particle positions along Left -> Center -> Right
  const particles = [0, 0.25, 0.5, 0.75].map((offset, idx) => {
    const prog = (phase * 0.28 + offset) % 1;
    const x = 36 + prog * 218;
    const y =
      128 +
      Math.sin(prog * Math.PI * 3.2 - phase * 1.6) * amp * (0.55 + prog * 0.45) +
      Math.cos(prog * Math.PI * 1.6 - phase * 0.9) * 8;
    return { id: idx, x, y, opacity: Math.sin(prog * Math.PI) };
  });

  const rightParticles = [0.12, 0.45, 0.78].map((offset, idx) => {
    const prog = (phase * 0.24 + offset) % 1;
    const x = 524 + prog * 220;
    const y = 128 + Math.sin(prog * Math.PI * 2.5 - phase * 1.2) * dampedAmp * (1 - prog * 0.45);
    return { id: idx, x, y, opacity: Math.sin(prog * Math.PI) };
  });

  // Reservoir fluid height (44px max inside central cylinder)
  const fluidH = Math.max(12, Math.min(54, 14 + invRatio * 38 + Math.sin(phase * 1.1) * 3));

  return (
    <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 lg:p-6 space-y-5">
      {/* Header + Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
        <div>
          <div className="text-xs font-medium text-[#0F766E]">意境动态推演 · Equilibrium Symphony</div>
          <h2 className="mt-0.5 text-base font-semibold text-[#0F172A]">
            产销动态平衡与多情景收敛意境画卷
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            实时映射左侧市场波动、中枢库存蓄水阻尼与右侧帕累托最优收敛轨迹
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            ariaLabel="动画推演情景切换"
            value={selectedKey}
            onChange={setSelectedKey}
            options={[
              { value: 'base', label: 'S1 基准最优' },
              { value: 'surge', label: `S2 洪峰 (+${surgePct}%)` },
              { value: 'crunch', label: `S3 受限 (-${crunchPct}%)` },
              { value: 'expand', label: `S4 扩产 (+${expandPct}%)` },
            ]}
          />
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-[#FAFBFD] text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 text-[#0F766E]" /> : <Play className="w-3.5 h-3.5 text-[#0F766E]" />}
            <span>{isPlaying ? '暂停推演' : '继续推演'}</span>
          </button>
        </div>
      </div>

      {/* Interactive SVG Symphony Canvas */}
      <div className="rounded-xl bg-[#FAFBFD] border border-[#E2E8F0] p-3 lg:p-4">
        <svg viewBox="0 0 780 256" className="w-full h-auto select-none">
          <defs>
            <linearGradient id="reservoirGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0F766E" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#0369A1" stopOpacity="0.52" />
            </linearGradient>
            <linearGradient id="waveAreaGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#B45309" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#0F766E" stopOpacity="0.14" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal guide lines */}
          <line x1="24" y1="128" x2="756" y2="128" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth="1" />
          <line x1="265" y1="24" x2="265" y2="232" stroke="#E2E8F0" strokeWidth="1" />
          <line x1="515" y1="24" x2="515" y2="232" stroke="#E2E8F0" strokeWidth="1" />

          {/* Zone Labels */}
          <text x="142" y="26" textAnchor="middle" className="fill-[#64748B] text-[11px] font-medium">
            一、市场需求波动感知
          </text>
          <text x="390" y="26" textAnchor="middle" className="fill-[#0F766E] text-[11px] font-semibold">
            二、S&amp;OP 蓄势缓冲与天平枢轴
          </text>
          <text x="638" y="26" textAnchor="middle" className="fill-[#64748B] text-[11px] font-medium">
            三、帕累托稳态收敛出力
          </text>

          {/* LEFT ZONE: Demand Wave */}
          <path d={wavePathD} fill="none" stroke={activeScenario.color} strokeWidth="2.2" strokeOpacity="0.85" />
          {particles.map((pt) => (
            <circle
              key={pt.id}
              cx={pt.x}
              cy={pt.y}
              r={3.5}
              fill={activeScenario.color}
              fillOpacity={Math.max(0.15, pt.opacity)}
            />
          ))}

          {/* CENTER ZONE: Rotating Astrolabe Ring & S&OP Buffer Reservoir + Balance Beam */}
          <g transform="translate(390, 128)">
            {/* Subtle outer orbital ring */}
            <circle
              cx="0"
              cy="0"
              r="76"
              fill="none"
              stroke="#CBD5E1"
              strokeWidth="1"
              strokeDasharray="6 6"
              transform={`rotate(${(phase * 14) % 360})`}
            />
            <circle
              cx="0"
              cy="0"
              r="58"
              fill="none"
              stroke="#0F766E"
              strokeOpacity="0.22"
              strokeWidth="1.2"
              strokeDasharray="18 8"
              transform={`rotate(${-(phase * 10) % 360})`}
            />

            {/* Overtime / Subcontract arc indicator when active */}
            {otSubShare > 0.01 && (
              <path
                d="M -68 -24 A 72 72 0 0 1 68 -24"
                fill="none"
                stroke="#B45309"
                strokeWidth={2 + otSubShare * 3}
                strokeOpacity={0.65}
                strokeLinecap="round"
              />
            )}

            {/* Central Buffer Reservoir Vessel */}
            <rect
              x="-34"
              y="-32"
              width="68"
              height="64"
              rx="8"
              fill="#FFFFFF"
              stroke="#94A3B8"
              strokeWidth="1.5"
            />
            <rect
              x="-32"
              y={30 - fluidH}
              width="64"
              height={fluidH}
              rx="6"
              fill="url(#reservoirGrad)"
            />
            <text x="0" y="-6" textAnchor="middle" className="fill-[#0F172A] text-[10.5px] font-semibold">
              安全库存池
            </text>
            <text x="0" y="12" textAnchor="middle" className="fill-[#0F766E] text-[11px] font-mono tabular-nums font-semibold">
              {currPeriod ? currPeriod.endingInventory.toLocaleString('zh-CN') : 0}
            </text>

            {/* Balance Beam pivoting around top fulcrum */}
            <g transform={`translate(0, -44) rotate(${clampedTilt.toFixed(2)})`}>
              <line x1="-66" y1="0" x2="66" y2="0" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="-66" cy="0" r="4" fill={activeScenario.color} />
              <circle cx="66" cy="0" r="4" fill="#0F766E" />
              <circle cx="0" cy="0" r="4.5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
            </g>
          </g>

          {/* RIGHT ZONE: Smoothed Output & Pareto Convergence Anchor */}
          <path d={smoothPathD} fill="none" stroke="#0F766E" strokeWidth="2.2" />
          {rightParticles.map((pt) => (
            <circle
              key={pt.id}
              cx={pt.x}
              cy={pt.y}
              r={3.5}
              fill="#0F766E"
              fillOpacity={Math.max(0.2, pt.opacity)}
            />
          ))}

          {/* Pareto convergence anchor at far right */}
          <g transform="translate(744, 128)">
            <circle cx="0" cy="0" r={10 + Math.sin(phase * 2) * 2} fill="#0F766E" fillOpacity="0.14" />
            <circle cx="0" cy="0" r="5" fill="#0F766E" stroke="#FFFFFF" strokeWidth="1.5" />
          </g>

          {/* Live Telemetry Readout Footer inside SVG */}
          <text x="32" y="242" className="fill-[#475569] text-[11px] font-mono tabular-nums">
            推演切片：{currPeriod?.monthLabel ?? 'M1'} · 需求 {currPeriod?.demand.toLocaleString('zh-CN')} {unitLabel}
          </text>
          <text x="390" y="242" textAnchor="middle" className="fill-[#0F172A] text-[11px] font-mono tabular-nums">
            总产出 {currPeriod?.totalProd.toLocaleString('zh-CN')} {unitLabel} · 倾角 {clampedTilt >= 0 ? '+' : ''}
            {clampedTilt.toFixed(1)}°
          </text>
          <text x="748" y="242" textAnchor="end" className="fill-[#0F766E] text-[11px] font-mono tabular-nums font-medium">
            满足率 {(activeScenario.plan.fillRate * 100).toFixed(1)}%
          </text>
        </svg>
      </div>

      {/* ~300-word Artistic & Conceptual Interpretation */}
      <div className="p-4 lg:p-5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#0F172A]">动画意境诠释 · 供应链综合计划的秩序之美</span>
          <span className="text-[#64748B]">动态平衡 · 资源协同 · 帕累托共生</span>
        </div>
        <p className="text-[13px] text-[#334155] leading-7 tracking-normal">
          供应链之妙，不在静止的完美，而在波动中的动态平衡。画面左侧起伏的浪潮，恰似瞬息万变的市场需求；右侧收敛的星轨，则象征多目标权衡下的帕累托最优境界。居于中央的 S&amp;OP 枢纽与库存蓄水池，犹如精密调谐的阻尼系统与天平：面对淡旺季脉冲与长交期约束，既不盲目追高导致产能震荡，亦不消极保守引发断供失信。正常产出、加班弹性与外协协同三条流束如江河汇流，借由安全库存的蓄盈济虚，将外部不确定性的剧烈冲击转化为内部节拍的从容呼吸。本平台正是以此“感需求、衡资源、调库存、定全局”为魂，融数学规划之严谨于可视化推演之灵动，助决策者在成本、效率与韧性的永恒张力间，寻得属于企业运营的秩序之美与共生之道。
        </p>
      </div>
    </section>
  );
};
