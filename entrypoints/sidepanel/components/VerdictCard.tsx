import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  ClaimVerdict,
  EvidenceItem,
  EvidenceSourceType,
  EvidenceStance,
  VerdictType,
} from '../../../lib/types';
import { ConfidenceRing } from './ConfidenceRing';

interface VerdictCardProps {
  verdict: ClaimVerdict;
  onRetry?: () => void;
}

const VERDICT_META: Record<
  VerdictType,
  { label: string; color: string; bg: string; Icon: typeof CheckCircle2 }
> = {
  supported: {
    label: 'Supported',
    color: 'var(--tl-supported)',
    bg: 'var(--tl-supported-bg)',
    Icon: CheckCircle2,
  },
  refuted: {
    label: 'Refuted',
    color: 'var(--tl-refuted)',
    bg: 'var(--tl-refuted-bg)',
    Icon: XCircle,
  },
  mixed: {
    label: 'Mixed',
    color: 'var(--tl-mixed)',
    bg: 'var(--tl-mixed-bg)',
    Icon: AlertTriangle,
  },
  unverified: {
    label: 'Unverified',
    color: 'var(--tl-unverified)',
    bg: 'var(--tl-unverified-bg)',
    Icon: HelpCircle,
  },
};

const SOURCE_LABEL: Record<EvidenceSourceType, string> = {
  factcheck: 'Fact Check',
  wikipedia: 'Wikipedia',
  gdelt: 'GDELT News',
};

const STANCE_LABEL: Record<EvidenceStance, { text: string; color: string }> = {
  supports: { text: 'Supports', color: 'var(--tl-supported)' },
  refutes: { text: 'Refutes', color: 'var(--tl-refuted)' },
  nei: { text: 'Context', color: 'var(--tl-text-muted)' },
};

function SourceCard({ item, index }: { item: EvidenceItem; index: number }) {
  const stanceMeta = STANCE_LABEL[item.stance];
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="tl-source-stagger block rounded-lg border p-2.5 transition-colors hover:border-[var(--tl-accent)]"
      style={{
        '--stagger-index': index,
        backgroundColor: 'var(--tl-bg)',
        borderColor: 'var(--tl-border)',
      } as React.CSSProperties}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="rounded px-1.5 py-0.5 font-medium"
            style={{
              backgroundColor: 'var(--tl-surface-muted)',
              color: 'var(--tl-text)',
            }}
          >
            {SOURCE_LABEL[item.source]}
          </span>
          {item.publisher && (
            <span
              className="truncate"
              style={{ color: 'var(--tl-text-muted)' }}
            >
              {item.publisher}
            </span>
          )}
          {item.rating && (
            <span
              className="rounded px-1.5 py-0.5 font-semibold"
              style={{
                backgroundColor: 'var(--tl-surface-muted)',
                color: stanceMeta.color,
              }}
            >
              {item.rating}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-medium" style={{ color: stanceMeta.color }}>
            {stanceMeta.text}
          </span>
          <ExternalLink className="h-3 w-3 opacity-60" />
        </div>
      </div>

      <div className="mt-1 text-xs font-medium leading-snug line-clamp-2">
        {item.title}
      </div>
      {item.snippet && (
        <p
          className="mt-1 text-[11px] leading-relaxed line-clamp-3"
          style={{ color: 'var(--tl-text-muted)' }}
        >
          {item.snippet}
        </p>
      )}
    </a>
  );
}

export function VerdictCard({ verdict, onRetry }: VerdictCardProps) {
  const meta = VERDICT_META[verdict.verdict];
  const Icon = meta.Icon;

  return (
    <article
      className="tl-card-enter rounded-xl border p-3.5 shadow-xs"
      style={{
        backgroundColor: 'var(--tl-surface)',
        borderColor: 'var(--tl-border)',
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={{ backgroundColor: meta.bg, color: meta.color }}
            >
              <Icon className="h-3.5 w-3.5" />
              {meta.label}
            </span>
            {verdict.cached && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: 'var(--tl-surface-muted)',
                  color: 'var(--tl-text-muted)',
                }}
              >
                Cached
              </span>
            )}
            {!verdict.usedLlm && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: 'var(--tl-surface-muted)',
                  color: 'var(--tl-text-muted)',
                }}
                title="Add an LLM API key in Options for deeper claim synthesis"
              >
                <ShieldAlert className="h-3 w-3" />
                Keyword mode
              </span>
            )}
          </div>
          <h3 className="mt-2 text-sm font-medium leading-snug">
            {verdict.claim}
          </h3>
        </div>
        <ConfidenceRing
          confidence={verdict.confidence}
          verdict={verdict.verdict}
        />
      </div>

      <p
        className="mt-2.5 text-xs leading-relaxed"
        style={{ color: 'var(--tl-text)' }}
      >
        {verdict.explanation}
      </p>

      {verdict.verdict === 'unverified' && (
        <div
          className="mt-2.5 rounded-lg px-2.5 py-2 text-[11px] leading-relaxed"
          style={{
            backgroundColor: 'var(--tl-surface-muted)',
            color: 'var(--tl-text-muted)',
          }}
        >
          <strong>Why Unverified?</strong> Retrieved public sources did not
          provide enough direct corroboration or refutation. TruthLens avoids
          guessing when evidence is thin.
        </div>
      )}

      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span
            className="text-[11px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--tl-text-muted)' }}
          >
            Sources ({verdict.evidence.length})
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--tl-accent)' }}
              title="Re-run fresh check (bypass cache)"
            >
              <RefreshCw className="h-3 w-3" />
              Re-check
            </button>
          )}
        </div>

        {verdict.evidence.length === 0 ? (
          <p
            className="rounded-lg border border-dashed p-2.5 text-xs"
            style={{
              borderColor: 'var(--tl-border)',
              color: 'var(--tl-text-muted)',
            }}
          >
            No matching records returned from Wikipedia, Fact Check Tools, or
            GDELT for this query.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {verdict.evidence.map((item, idx) => (
              <SourceCard key={item.id} item={item} index={idx} />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
