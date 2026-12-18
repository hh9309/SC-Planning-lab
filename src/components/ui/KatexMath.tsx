import React, { useEffect, useRef } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface KatexMathProps {
  math: string;
  displayMode?: boolean;
  className?: string;
}

export const KatexMath: React.FC<KatexMathProps> = ({
  math,
  displayMode = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement & HTMLSpanElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    katex.render(math, el, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  }, [math, displayMode]);

  if (displayMode) {
    return (
      <div
        ref={containerRef}
        className={`overflow-x-auto py-1 text-[#0F172A] ${className}`}
      />
    );
  }

  return (
    <span
      ref={containerRef}
      className={`inline-block align-baseline ${className}`}
    />
  );
};
