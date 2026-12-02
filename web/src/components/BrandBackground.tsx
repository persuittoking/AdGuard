import React, { useMemo } from 'react';
import { useIsDark } from '../lib/theme';

/**
 * Decorative background matching the AdGuard UZ logo: circuit traces with
 * travelling light pulses, a faint dot grid and soft blue glows.
 * Pure SVG/CSS, no interaction (pointer-events: none), respects reduced motion.
 */

// small deterministic RNG so the pattern is identical on every render
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface Trace {
  d: string;
  end: [number, number];
  start: [number, number];
  len: number;
  delay: number;
  dur: number;
}

/** Build right-angle / 45° "PCB" traces starting from one side of a 1000×1000 box. */
function buildTraces(side: 'left' | 'right', count: number, seed: number): Trace[] {
  const r = rng(seed);
  const out: Trace[] = [];
  for (let i = 0; i < count; i++) {
    const y0 = 60 + (i / count) * 880 + r() * 30;
    const dir = side === 'left' ? 1 : -1;
    let x = side === 'left' ? -10 : 1010;
    let y = y0;
    const pts: Array<[number, number]> = [[x, y]];
    const segs = 2 + Math.floor(r() * 3);
    let len = 0;
    for (let k = 0; k < segs; k++) {
      const run = 60 + r() * 160;
      x += dir * run;
      pts.push([x, y]);
      len += run;
      if (k < segs - 1) {
        const diag = (r() > 0.5 ? 1 : -1) * (20 + r() * 50);
        x += dir * Math.abs(diag);
        y += diag;
        pts.push([x, y]);
        len += Math.abs(diag) * 1.414;
      }
    }
    out.push({
      d: 'M' + pts.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join(' L'),
      start: pts[0],
      end: pts[pts.length - 1],
      len,
      delay: r() * 8,
      dur: 4 + r() * 5,
    });
  }
  return out;
}

export function BrandBackground({ intensity = 1, className = '' }: { intensity?: number; className?: string }) {
  const left = useMemo(() => buildTraces('left', 14, 7), []);
  const right = useMemo(() => buildTraces('right', 14, 19), []);
  const traces = [...left, ...right];
  const dark = useIsDark();
  const c = dark
    ? { trace: 'rgba(148,163,184,0.16)', node: 'rgba(148,163,184,0.28)', pulse: '#38BDF8', dots: 'rgba(148,163,184,0.18)', g1: 'bg-sky-500/10', g2: 'bg-blue-700/15', g3: 'bg-indigo-700/10' }
    : { trace: 'rgba(15,43,91,0.10)', node: 'rgba(15,43,91,0.18)', pulse: '#2563EB', dots: 'rgba(15,23,42,0.10)', g1: 'bg-sky-300/25', g2: 'bg-blue-200/30', g3: 'bg-indigo-200/25' };

  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} style={{ opacity: intensity }}>
      {/* soft glows */}
      <div className={`absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[500px] rounded-full blur-3xl ${c.g1}`} />
      <div className={`absolute bottom-[-200px] left-[-150px] w-[600px] h-[600px] rounded-full blur-3xl ${c.g2}`} />
      <div className={`absolute bottom-[-200px] right-[-150px] w-[600px] h-[600px] rounded-full blur-3xl ${c.g3}`} />

      {/* dot grid, fading towards the centre */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(${c.dots} 1px, transparent 1px)`,
          backgroundSize: '26px 26px',
          maskImage: 'radial-gradient(ellipse at center, transparent 30%, black 85%)',
          WebkitMaskImage: 'radial-gradient(ellipse at center, transparent 30%, black 85%)',
        }}
      />

      {/* circuit traces */}
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1000 1000" preserveAspectRatio="none">
        <defs>
          <filter id="ag-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {traces.map((t, i) => (
          <g key={i}>
            <path d={t.d} fill="none" stroke={c.trace} strokeWidth={1.1} vectorEffect="non-scaling-stroke" />
            <circle cx={t.end[0]} cy={t.end[1]} r={3} fill="none" stroke={c.node} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <path
              d={t.d}
              fill="none"
              stroke={c.pulse}
              strokeWidth={1.6}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              filter="url(#ag-glow)"
              pathLength={1000}
              className="ag-pulse"
              style={{
                animationDuration: `${t.dur}s`,
                animationDelay: `${t.delay}s`,
              }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
