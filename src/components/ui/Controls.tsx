import React from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (val: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#EFF2F6] p-1 border border-[#E2E8F0]"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-white text-[#0F172A] shadow-xs border border-[#E2E8F0]/80'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function LabeledSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  formatValue,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
  formatValue?: (val: number) => string;
}) {
  const display = formatValue ? formatValue(value) : `${value}${unit}`;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#475569] font-medium">{label}</span>
        <span className="font-mono tabular-nums font-semibold text-[#0F172A]">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 bg-[#E2E8F0] rounded-sm appearance-none cursor-pointer accent-[#0F766E]"
      />
      <div className="flex justify-between text-[11px] text-[#94A3B8] font-mono tabular-nums">
        <span>{formatValue ? formatValue(min) : `${min}${unit}`}</span>
        <span>{formatValue ? formatValue(max) : `${max}${unit}`}</span>
      </div>
    </div>
  );
}

export function KpiMetric({
  label,
  value,
  subtext,
  tone = 'neutral',
}: {
  label: React.ReactNode;
  value: string;
  subtext?: React.ReactNode;
  tone?: 'neutral' | 'teal' | 'amber' | 'crimson';
}) {
  const valueTone =
    tone === 'teal'
      ? 'text-[#0F766E]'
      : tone === 'amber'
      ? 'text-[#B45309]'
      : tone === 'crimson'
      ? 'text-[#BE123C]'
      : 'text-[#0F172A]';

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3.5">
      <div className="text-xs text-[#64748B] font-medium truncate">{label}</div>
      <div className={`mt-1 text-xl font-semibold font-mono tabular-nums tracking-tight ${valueTone}`}>
        {value}
      </div>
      {subtext && <div className="mt-1 text-xs text-[#64748B] truncate">{subtext}</div>}
    </div>
  );
}

export function SectionHeader({
  index,
  title,
  subtitle,
  rightSlot,
}: {
  index: string;
  title: string;
  subtitle: string;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
      <div className="max-w-3xl">
        <div className="text-xs font-medium text-[#0F766E] tracking-wide mb-1">
          模块 {index}
        </div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight" style={{ textWrap: 'balance' }}>
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-[#475569] leading-relaxed">{subtitle}</p>
      </div>
      {rightSlot && <div className="shrink-0 flex flex-wrap items-center gap-2.5">{rightSlot}</div>}
    </div>
  );
}

export function formatCurrencyWan(amount: number): string {
  if (Math.abs(amount) >= 10000) {
    return `${(amount / 10000).toFixed(1)} 万`;
  }
  return `${Math.round(amount).toLocaleString('zh-CN')} 元`;
}

export function formatInt(n: number): string {
  return Math.round(n).toLocaleString('zh-CN');
}
