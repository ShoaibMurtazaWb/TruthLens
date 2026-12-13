import type { VerdictType } from '../../../lib/types';

interface ConfidenceRingProps {
  confidence: number;
  verdict: VerdictType;
  size?: number;
}

const VERDICT_STROKE: Record<VerdictType, string> = {
  supported: 'var(--tl-supported)',
  refuted: 'var(--tl-refuted)',
  mixed: 'var(--tl-mixed)',
  unverified: 'var(--tl-unverified)',
};

export function ConfidenceRing({
  confidence,
  verdict,
  size = 42,
}: ConfidenceRingProps) {
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, confidence));
  const offset = circumference * (1 - clamped);
  const pct = Math.round(clamped * 100);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`Truth score ${pct}%`}
      title={`Truth score: ${pct}% (0% = False, 50% = Unverified, 100% = True)`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--tl-border)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={VERDICT_STROKE[verdict]}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 450ms ease-out' }}
        />
      </svg>
      <span className="absolute text-[10px] font-semibold tabular-nums">
        {pct}%
      </span>
    </div>
  );
}
