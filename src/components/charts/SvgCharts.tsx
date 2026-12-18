import React, { useState } from 'react';

export interface BarLinePoint {
  label: string;
  bars: Array<{ key: string; name: string; value: number; color: string }>;
  lines?: Array<{ key: string; name: string; value: number; color: string; dashed?: boolean }>;
}

export const StackedBarLineChart: React.FC<{
  data: BarLinePoint[];
  height?: number;
  unit?: string;
}> = ({ data, height = 280, unit = '' }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 760;
  const padL = 56;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    10,
    ...data.map((d) => {
      const barSum = d.bars.reduce((s, b) => s + b.value, 0);
      const lineMax = d.lines ? Math.max(...d.lines.map((l) => l.value)) : 0;
      return Math.max(barSum, lineMax);
    })
  );
  const yMax = Math.ceil(maxVal * 1.15);

  const xStep = plotW / Math.max(1, data.length);
  const barW = Math.min(34, xStep * 0.56);

  const yPos = (val: number) => padT + plotH - (val / yMax) * plotH;

  const lineKeys = data[0]?.lines ?? [];

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Y-axis gridlines */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = Math.round(yMax * t);
          const y = yPos(val);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeWidth={1} strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#64748B] text-[11px] font-mono tabular-nums"
              >
                {val >= 10000 ? `${(val / 1000).toFixed(1)}k` : val}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {data.map((d, i) => {
          const cx = padL + i * xStep + xStep / 2;
          const x = cx - barW / 2;
          let acc = 0;
          const isHovered = hoverIdx === i;

          return (
            <g
              key={`${d.label}-${i}`}
              onMouseEnter={() => setHoverIdx(i)}
              className="cursor-pointer"
            >
              {isHovered && (
                <rect
                  x={padL + i * xStep}
                  y={padT}
                  width={xStep}
                  height={plotH}
                  fill="#0F172A"
                  fillOpacity={0.03}
                />
              )}
              {d.bars.map((b) => {
                const h = (b.value / yMax) * plotH;
                const y = yPos(acc + b.value);
                acc += b.value;
                return (
                  <rect
                    key={b.key}
                    x={x}
                    y={y}
                    width={barW}
                    height={Math.max(0, h)}
                    fill={b.color}
                    fillOpacity={isHovered ? 0.95 : 0.85}
                    rx={1.5}
                  />
                );
              })}
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className={`text-[11px] font-mono tabular-nums ${isHovered ? 'fill-[#0F172A] font-semibold' : 'fill-[#64748B]'}`}
              >
                {d.label}
              </text>
            </g>
          );
        })}

        {/* Lines */}
        {lineKeys.map((lineMeta, li) => {
          const pts = data.map((d, i) => {
            const cx = padL + i * xStep + xStep / 2;
            const val = d.lines?.[li]?.value ?? 0;
            return `${cx},${yPos(val)}`;
          });
          return (
            <g key={lineMeta.key} className="pointer-events-none">
              <polyline
                fill="none"
                stroke={lineMeta.color}
                strokeWidth={2.2}
                strokeDasharray={lineMeta.dashed ? '5 4' : undefined}
                points={pts.join(' ')}
              />
              {data.map((d, i) => {
                const cx = padL + i * xStep + xStep / 2;
                const val = d.lines?.[li]?.value ?? 0;
                return (
                  <circle
                    key={`${lineMeta.key}-${i}`}
                    cx={cx}
                    cy={yPos(val)}
                    r={hoverIdx === i ? 4.5 : 3}
                    fill="#FFFFFF"
                    stroke={lineMeta.color}
                    strokeWidth={2}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#475569]">
        {data[0]?.bars.map((b) => (
          <div key={b.key} className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-2.5 rounded-[2px]" style={{ backgroundColor: b.color }} />
            <span>{b.name}</span>
          </div>
        ))}
        {lineKeys.map((l) => (
          <div key={l.key} className="flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t-2"
              style={{
                borderColor: l.color,
                borderTopStyle: l.dashed ? 'dashed' : 'solid',
              }}
            />
            <span>{l.name}</span>
          </div>
        ))}
      </div>

      {/* Hover Tooltip Bar */}
      {hoverIdx !== null && data[hoverIdx] && (
        <div className="mt-2.5 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
          <span className="font-semibold text-[#0F172A]">{data[hoverIdx].label}</span>
          {data[hoverIdx].bars.map((b) => (
            <span key={b.key} className="text-[#475569] font-mono tabular-nums">
              {b.name}: <strong className="text-[#0F172A]">{b.value.toLocaleString('zh-CN')}</strong>{unit}
            </span>
          ))}
          {data[hoverIdx].lines?.map((l) => (
            <span key={l.key} className="text-[#475569] font-mono tabular-nums">
              {l.name}: <strong className="text-[#0F172A]">{l.value.toLocaleString('zh-CN')}</strong>{unit}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export const DualCurveLineChart: React.FC<{
  labels: string[];
  series: Array<{
    key: string;
    name: string;
    values: number[];
    color: string;
    fillArea?: boolean;
    dashed?: boolean;
  }>;
  band?: { lower: number[]; upper: number[]; color: string; label: string };
  height?: number;
  unit?: string;
}> = ({ labels, series, band, height = 260, unit = '' }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 760;
  const padL = 56;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = [
    ...series.flatMap((s) => s.values),
    ...(band ? [...band.lower, ...band.upper] : []),
  ];
  const maxVal = Math.max(10, ...allVals);
  const yMax = Math.ceil(maxVal * 1.15);

  const xPos = (i: number) => padL + (i / Math.max(1, labels.length - 1)) * plotW;
  const yPos = (v: number) => padT + plotH - (v / yMax) * plotH;

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = Math.round(yMax * t);
          const y = yPos(val);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-[#64748B] text-[11px] font-mono tabular-nums">
                {val >= 10000 ? `${(val / 1000).toFixed(1)}k` : val}
              </text>
            </g>
          );
        })}

        {band && labels.length > 1 && (
          <polygon
            fill={band.color}
            fillOpacity={0.12}
            points={[
              ...band.upper.map((u, i) => `${xPos(i)},${yPos(u)}`),
              ...band.lower
                .slice()
                .reverse()
                .map((l, idx) => `${xPos(labels.length - 1 - idx)},${yPos(l)}`),
            ].join(' ')}
          />
        )}

        {series.map((s) => {
          const pts = s.values.map((v, i) => `${xPos(i)},${yPos(v)}`);
          return (
            <g key={s.key}>
              {s.fillArea && labels.length > 1 && (
                <polygon
                  fill={s.color}
                  fillOpacity={0.09}
                  points={`${xPos(0)},${yPos(0)} ${pts.join(' ')} ${xPos(labels.length - 1)},${yPos(0)}`}
                />
              )}
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth={2.2}
                strokeDasharray={s.dashed ? '6 4' : undefined}
                points={pts.join(' ')}
              />
            </g>
          );
        })}

        {labels.map((lbl, i) => {
          const cx = xPos(i);
          return (
            <g key={`${lbl}-${i}`} onMouseEnter={() => setHoverIdx(i)} className="cursor-pointer">
              <rect x={cx - 18} y={padT} width={36} height={plotH} fill="transparent" />
              {hoverIdx === i && (
                <line x1={cx} y1={padT} x2={cx} y2={padT + plotH} stroke="#94A3B8" strokeDasharray="3 3" />
              )}
              {series.map((s) => (
                <circle
                  key={`${s.key}-${i}`}
                  cx={cx}
                  cy={yPos(s.values[i] ?? 0)}
                  r={hoverIdx === i ? 4.5 : 2.8}
                  fill="#FFFFFF"
                  stroke={s.color}
                  strokeWidth={2}
                />
              ))}
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className={`text-[11px] font-mono tabular-nums ${hoverIdx === i ? 'fill-[#0F172A] font-semibold' : 'fill-[#64748B]'}`}
              >
                {lbl}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#475569]">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t-2"
              style={{ borderColor: s.color, borderTopStyle: s.dashed ? 'dashed' : 'solid' }}
            />
            <span>{s.name}</span>
          </div>
        ))}
        {band && (
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-2.5 rounded-[2px]" style={{ backgroundColor: band.color, opacity: 0.25 }} />
            <span>{band.label}</span>
          </div>
        )}
      </div>

      {hoverIdx !== null && (
        <div className="mt-2.5 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
          <span className="font-semibold text-[#0F172A]">{labels[hoverIdx]}</span>
          {series.map((s) => (
            <span key={s.key} className="text-[#475569] font-mono tabular-nums">
              {s.name}: <strong className="text-[#0F172A]">{Math.round(s.values[hoverIdx] ?? 0).toLocaleString('zh-CN')}</strong>{unit}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export const RadarComparisonChart: React.FC<{
  axes: Array<{ key: string; label: string; value: number }>;
  size?: number;
}> = ({ axes, size = 260 }) => {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.34;
  const n = axes.length;

  const angleFor = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const ptAt = (i: number, rRatio: number) => {
    const a = angleFor(i);
    return {
      x: cx + Math.cos(a) * radius * rRatio,
      y: cy + Math.sin(a) * radius * rRatio,
    };
  };

  const dataPts = axes.map((ax, i) => {
    const p = ptAt(i, Math.max(0.08, Math.min(1, ax.value / 100)));
    return `${p.x},${p.y}`;
  });

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[260px] h-auto mx-auto select-none">
      {[0.25, 0.5, 0.75, 1].map((ring) => {
        const ringPts = axes.map((_, i) => {
          const p = ptAt(i, ring);
          return `${p.x},${p.y}`;
        });
        return (
          <polygon
            key={ring}
            points={ringPts.join(' ')}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth={1}
          />
        );
      })}
      {axes.map((ax, i) => {
        const outer = ptAt(i, 1);
        const lbl = ptAt(i, 1.24);
        return (
          <g key={ax.key}>
            <line x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke="#E2E8F0" strokeWidth={1} />
            <text
              x={lbl.x}
              y={lbl.y + 3}
              textAnchor="middle"
              className="fill-[#475569] text-[10.5px] font-medium"
            >
              {ax.label}
            </text>
          </g>
        );
      })}
      <polygon
        points={dataPts.join(' ')}
        fill="#0F766E"
        fillOpacity={0.18}
        stroke="#0F766E"
        strokeWidth={2}
      />
      {axes.map((ax, i) => {
        const p = ptAt(i, Math.max(0.08, Math.min(1, ax.value / 100)));
        return <circle key={ax.key} cx={p.x} cy={p.y} r={3.2} fill="#0F766E" />;
      })}
    </svg>
  );
};

export const WaterfallChart: React.FC<{
  items: Array<{ label: string; value: number; isTotal?: boolean; color?: string }>;
  height?: number;
}> = ({ items, height = 250 }) => {
  const width = 680;
  const padL = 62;
  const padR = 20;
  const padT = 24;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  let running = 0;
  const bars = items.map((item) => {
    if (item.isTotal) {
      return { ...item, start: 0, end: item.value };
    }
    const start = running;
    const end = running + item.value;
    running = end;
    return { ...item, start, end };
  });

  const allY = [0, ...bars.flatMap((b) => [b.start, b.end])];
  const minY = Math.min(0, ...allY);
  const maxY = Math.max(10, ...allY) * 1.12;
  const range = Math.max(1, maxY - minY);

  const yPos = (v: number) => padT + plotH - ((v - minY) / range) * plotH;
  const xStep = plotW / Math.max(1, bars.length);
  const barW = Math.min(54, xStep * 0.56);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const val = minY + range * t;
        const y = yPos(val);
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
            <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-[#64748B] text-[10.5px] font-mono tabular-nums">
              {Math.round(val / 10000)}万
            </text>
          </g>
        );
      })}
      <line x1={padL} y1={yPos(0)} x2={width - padR} y2={yPos(0)} stroke="#94A3B8" strokeWidth={1} />

      {bars.map((b, i) => {
        const cx = padL + i * xStep + xStep / 2;
        const x = cx - barW / 2;
        const top = yPos(Math.max(b.start, b.end));
        const bottom = yPos(Math.min(b.start, b.end));
        const h = Math.max(2, bottom - top);
        const fill =
          b.color ??
          (b.isTotal ? '#0F766E' : b.value >= 0 ? '#0369A1' : '#B45309');

        return (
          <g key={`${b.label}-${i}`}>
            <rect x={x} y={top} width={barW} height={h} fill={fill} fillOpacity={0.86} rx={2} />
            <text
              x={cx}
              y={top - 6}
              textAnchor="middle"
              className="fill-[#0F172A] text-[10.5px] font-mono tabular-nums font-medium"
            >
              {b.value >= 0 && !b.isTotal ? '+' : ''}
              {Math.abs(b.value) >= 10000
                ? `${(b.value / 10000).toFixed(1)}万`
                : `${Math.round(b.value)}`}
            </text>
            <text x={cx} y={height - 10} textAnchor="middle" className="fill-[#475569] text-[11px]">
              {b.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export interface SankeyNodeItem {
  id: string;
  label: string;
  value: number;
  color: string;
}

export const SankeyFlowChart: React.FC<{
  sources: SankeyNodeItem[];
  sinks: SankeyNodeItem[];
  hubLabel: string;
  unitLabel: string;
  backlogGap?: number;
}> = ({ sources, sinks, hubLabel, unitLabel, backlogGap = 0 }) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const validSources = sources.filter((s) => s.value > 0);
  const validSinks = sinks.filter((s) => s.value > 0);

  const totalSourceVal = Math.max(
    1,
    validSources.reduce((sum, s) => sum + s.value, 0)
  );
  const totalSinkVal = Math.max(
    1,
    validSinks.reduce((sum, s) => sum + s.value, 0)
  );

  const svgW = 760;
  const svgH = 264;
  const padT = 32;
  const padB = 22;
  const usableH = svgH - padT - padB;
  const nodeW = 16;

  const srcX = 148;
  const hubX = 372;
  const snkX = 596;

  const srcGap = Math.max(6, (validSources.length - 1) * 10);
  const srcAvailH = Math.max(40, usableH - srcGap);
  let srcYCursor = padT;
  const srcLayout = validSources.map((s) => {
    const h = Math.max(10, (s.value / totalSourceVal) * srcAvailH);
    const y0 = srcYCursor;
    srcYCursor += h + 10;
    return { ...s, y0, h };
  });

  // Center the source stack vertically
  const srcStackH =
    srcLayout.length > 0
      ? srcLayout[srcLayout.length - 1].y0 + srcLayout[srcLayout.length - 1].h - srcLayout[0].y0
      : 0;
  const srcOffset = Math.max(0, (usableH - srcStackH) / 2);
  srcLayout.forEach((s) => {
    s.y0 += srcOffset;
  });

  const snkGap = Math.max(6, (validSinks.length - 1) * 12);
  const snkAvailH = Math.max(40, usableH - snkGap);
  let snkYCursor = padT;
  const snkLayout = validSinks.map((s) => {
    const h = Math.max(12, (s.value / totalSinkVal) * snkAvailH);
    const y0 = snkYCursor;
    snkYCursor += h + 12;
    return { ...s, y0, h };
  });

  const snkStackH =
    snkLayout.length > 0
      ? snkLayout[snkLayout.length - 1].y0 + snkLayout[snkLayout.length - 1].h - snkLayout[0].y0
      : 0;
  const snkOffset = Math.max(0, (usableH - snkStackH) / 2);
  snkLayout.forEach((s) => {
    s.y0 += snkOffset;
  });

  const hubH = Math.max(96, usableH * 0.78);
  const hubY0 = padT + (usableH - hubH) / 2;

  // Build stacked segments along left/right edge of hub
  let hubLeftCursor = hubY0;
  const leftRibbons = srcLayout.map((s) => {
    const hh = (s.value / totalSourceVal) * hubH;
    const hy0 = hubLeftCursor;
    hubLeftCursor += hh;
    const x0 = srcX + nodeW;
    const x1 = hubX;
    const cx = (x0 + x1) / 2;
    const d = `M ${x0} ${s.y0} C ${cx} ${s.y0}, ${cx} ${hy0}, ${x1} ${hy0} L ${x1} ${hy0 + hh} C ${cx} ${hy0 + hh}, ${cx} ${s.y0 + s.h}, ${x0} ${s.y0 + s.h} Z`;
    return { ...s, d };
  });

  let hubRightCursor = hubY0;
  const rightRibbons = snkLayout.map((s) => {
    const hh = (s.value / totalSinkVal) * hubH;
    const hy0 = hubRightCursor;
    hubRightCursor += hh;
    const x0 = hubX + nodeW + 4;
    const x1 = snkX;
    const cx = (x0 + x1) / 2;
    const d = `M ${x0} ${hy0} C ${cx} ${hy0}, ${cx} ${s.y0}, ${x1} ${s.y0} L ${x1} ${s.y0 + s.h} C ${cx} ${s.y0 + s.h}, ${cx} ${hy0 + hh}, ${x0} ${hy0 + hh} Z`;
    return { ...s, d };
  });

  const allNodes = [...srcLayout, ...snkLayout];
  const hoveredNode = allNodes.find((n) => n.id === hoveredId) ?? null;

  return (
    <div className="space-y-2.5">
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full h-auto bg-[#FAFBFD] rounded-lg border border-[#E2E8F0] select-none"
        onMouseLeave={() => setHoveredId(null)}
      >
        <text x={srcX + nodeW / 2} y={18} textAnchor="middle" className="fill-[#64748B] text-[11px] font-medium">
          供给来源侧
        </text>
        <text x={hubX + (nodeW + 4) / 2} y={18} textAnchor="middle" className="fill-[#0F766E] text-[11px] font-semibold">
          {hubLabel}
        </text>
        <text x={snkX + nodeW / 2} y={18} textAnchor="middle" className="fill-[#64748B] text-[11px] font-medium">
          需求交付与库存去向
        </text>

        {/* Left Ribbons */}
        {leftRibbons.map((r) => {
          const active = hoveredId === null || hoveredId === r.id;
          return (
            <path
              key={`lr-${r.id}`}
              d={r.d}
              fill={r.color}
              fillOpacity={hoveredId === r.id ? 0.45 : active ? 0.24 : 0.08}
              onMouseEnter={() => setHoveredId(r.id)}
              className="transition-opacity duration-150 cursor-pointer"
            />
          );
        })}

        {/* Right Ribbons */}
        {rightRibbons.map((r) => {
          const active = hoveredId === null || hoveredId === r.id;
          return (
            <path
              key={`rr-${r.id}`}
              d={r.d}
              fill={r.color}
              fillOpacity={hoveredId === r.id ? 0.45 : active ? 0.24 : 0.08}
              onMouseEnter={() => setHoveredId(r.id)}
              className="transition-opacity duration-150 cursor-pointer"
            />
          );
        })}

        {/* Source Nodes & Labels */}
        {srcLayout.map((s) => (
          <g key={s.id} onMouseEnter={() => setHoveredId(s.id)} className="cursor-pointer">
            <rect x={srcX} y={s.y0} width={nodeW} height={s.h} rx={3} fill={s.color} />
            <text
              x={srcX - 8}
              y={s.y0 + s.h / 2 - 2}
              textAnchor="end"
              className="fill-[#0F172A] text-[11px] font-medium"
            >
              {s.label}
            </text>
            <text
              x={srcX - 8}
              y={s.y0 + s.h / 2 + 11}
              textAnchor="end"
              className="fill-[#64748B] text-[10px] font-mono tabular-nums"
            >
              {s.value.toLocaleString('zh-CN')} ({((s.value / totalSourceVal) * 100).toFixed(1)}%)
            </text>
          </g>
        ))}

        {/* Central Hub Node */}
        <rect x={hubX} y={hubY0} width={nodeW + 4} height={hubH} rx={4} fill="#0F766E" />
        <text
          x={hubX + (nodeW + 4) / 2}
          y={hubY0 + hubH + 16}
          textAnchor="middle"
          className="fill-[#0F172A] text-[11px] font-mono tabular-nums font-semibold"
        >
          总池 {totalSourceVal.toLocaleString('zh-CN')} {unitLabel}
        </text>

        {/* Sink Nodes & Labels */}
        {snkLayout.map((s) => (
          <g key={s.id} onMouseEnter={() => setHoveredId(s.id)} className="cursor-pointer">
            <rect x={snkX} y={s.y0} width={nodeW} height={s.h} rx={3} fill={s.color} />
            <text
              x={snkX + nodeW + 8}
              y={s.y0 + s.h / 2 - 2}
              textAnchor="start"
              className="fill-[#0F172A] text-[11px] font-medium"
            >
              {s.label}
            </text>
            <text
              x={snkX + nodeW + 8}
              y={s.y0 + s.h / 2 + 11}
              textAnchor="start"
              className="fill-[#64748B] text-[10px] font-mono tabular-nums"
            >
              {s.value.toLocaleString('zh-CN')} ({((s.value / totalSinkVal) * 100).toFixed(1)}%)
            </text>
          </g>
        ))}

        {/* Optional End-of-Horizon Backlog Callout */}
        {backlogGap > 0 && (
          <text
            x={svgW - 16}
            y={svgH - 8}
            textAnchor="end"
            className="fill-[#BE123C] text-[10.5px] font-mono tabular-nums font-medium"
          >
            期末未满足缺口：{backlogGap.toLocaleString('zh-CN')} {unitLabel}
          </text>
        )}
      </svg>

      {/* Interactive Status Bar */}
      <div className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
        {hoveredNode ? (
          <>
            <span>
              节点聚焦：<strong className="text-[#0F172A]">{hoveredNode.label}</strong>
            </span>
            <span className="font-mono tabular-nums">
              流量：<strong className="text-[#0F766E]">{hoveredNode.value.toLocaleString('zh-CN')}</strong> {unitLabel} · 占总池{' '}
              <strong>
                {((hoveredNode.value / (srcLayout.some((n) => n.id === hoveredNode.id) ? totalSourceVal : totalSinkVal)) * 100).toFixed(1)}%
              </strong>
            </span>
          </>
        ) : (
          <>
            <span>全周期物料平衡守恒：期初库存 + 总产出 = 市场交付 + 期末结转库存</span>
            <span className="font-mono tabular-nums text-[#0F172A]">
              悬停任意节点可高亮对应资源流向
            </span>
          </>
        )}
      </div>
    </div>
  );
};

