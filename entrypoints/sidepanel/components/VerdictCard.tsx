import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  RefreshCw,
  Settings,
  XCircle,
} from 'lucide-react';
import { Badge, Button, Card } from '../../../components/ui/primitives';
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
  {
    label: string;
    subtitle: string;
    color: string;
    bg: string;
    Icon: typeof CheckCircle2;
  }
> = {
  supported: {
    label: 'Supported',
    subtitle: 'Evidence confirms this claim',
    color: 'var(--tl-supported)',
    bg: 'var(--tl-supported-bg)',
    Icon: CheckCircle2,
  },
  refuted: {
    label: 'Likely False',
    subtitle: 'Evidence contradicts this claim',
    color: 'var(--tl-refuted)',
    bg: 'var(--tl-refuted-bg)',
    Icon: XCircle,
  },
  mixed: {
    label: 'Mixed',
    subtitle: 'Sources partially conflict',
    color: 'var(--tl-mixed)',
    bg: 'var(--tl-mixed-bg)',
    Icon: AlertTriangle,
  },
  unverified: {
    label: 'Unverified',
    subtitle: 'Insufficient direct evidence',
    color: 'var(--tl-unverified)',
    bg: 'var(--tl-unverified-bg)',
    Icon: HelpCircle,
  },
};

const SOURCE_LABEL: Record<EvidenceSourceType, string> = {
  factcheck: 'Fact Check',
  wikipedia: 'Wikipedia',
  gdelt: 'GDELT',
};

const STANCE_LABEL: Record<EvidenceStance, { text: string; color: string }> = {
  supports: { text: 'Supports', color: 'var(--tl-supported)' },
  refutes: { text: 'Refutes', color: 'var(--tl-refuted)' },
  nei: { text: 'Context', color: 'var(--tl-text-muted)' },
};

function TruthMeter({ score, color }: { score: number; color: string }) {
  const pct = Math.max(2, Math.min(98, Math.round(score * 100)));
  return (
    <div className="mt-3">
      <div
        className="relative h-1.5 w-full rounded-full"
        style={{ backgroundColor: 'var(--tl-surface-muted)' }}
      >
        <div
          className="absolute inset-0 rounded-full opacity-55"
          style={{
            background:
              'linear-gradient(90deg, var(--tl-refuted) 0%, var(--tl-mixed) 50%, var(--tl-supported) 100%)',
          }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3 w-3 rounded-full border-2 shadow-xs transition-all duration-500 ease-out"
          style={{
            left: `${pct}%`,
            backgroundColor: color,
            borderColor: 'var(--tl-surface)',
          }}
        />
      </div>
      <div
        className="mt-1 flex justify-between text-[10px]"
        style={{ color: 'var(--tl-text-muted)' }}
      >
        <span>False</span>
        <span>Unverified</span>
        <span>True</span>
      </div>
    </div>
  );
}

function SourceCard({ item, index }: { item: EvidenceItem; index: number }) {
  const stanceMeta = STANCE_LABEL[item.stance];
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="tl-source-stagger block rounded-lg border p-2.5 transition-colors hover:bg-[var(--tl-surface-muted)]"
      style={{
        '--stagger-index': index,
        backgroundColor: 'var(--tl-bg)',
        borderColor: 'var(--tl-border)',
      } as React.CSSProperties}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Badge>{SOURCE_LABEL[item.source]}</Badge>
          {item.publisher && item.publisher !== SOURCE_LABEL[item.source] && (
            <span
              className="truncate"
              style={{ color: 'var(--tl-text-muted)' }}
            >
              {item.publisher}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-medium" style={{ color: stanceMeta.color }}>
            {stanceMeta.text}
          </span>
          <ExternalLink className="h-3 w-3 opacity-50" />
        </div>
      </div>

      <div className="mt-1.5 text-xs font-medium leading-snug line-clamp-2">
        {item.title}
      </div>
      {item.snippet && (
        <p
          className="mt-1 text-[11px] leading-relaxed line-clamp-2"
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
    <Card className="tl-card-enter overflow-hidden">
      {/* Clean shadcn-style Verdict Header */}
      <div
        className="px-4 py-3 border-b"
        style={{
          backgroundColor: meta.bg,
          borderColor: 'var(--tl-border)',
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon className="h-4.5 w-4.5 shrink-0" style={{ color: meta.color }} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="text-sm font-semibold tracking-tight"
                  style={{ color: meta.color }}
                >
                  {meta.label}
                </span>
                <Badge>
                  {verdict.usedLlm ? 'AI' : 'Keyword'}
                </Badge>
              </div>
              <p
                className="text-[11px] truncate"
                style={{ color: 'var(--tl-text-muted)' }}
              >
                {meta.subtitle}
              </p>
            </div>
          </div>

          <ConfidenceRing
            confidence={verdict.confidence}
            verdict={verdict.verdict}
          />
        </div>

        <TruthMeter score={verdict.confidence} color={meta.color} />
      </div>

      {/* Body */}
      <div className="p-4 space-y-3">
        <div>
          <h3 className="text-sm font-semibold leading-snug">{verdict.claim}</h3>
          <p
            className="mt-1.5 text-xs leading-relaxed"
            style={{ color: 'var(--tl-text-muted)' }}
          >
            {verdict.explanation}
          </p>
        </div>

        {!verdict.usedLlm && (
          <div
            className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px]"
            style={{
              backgroundColor: 'var(--tl-surface-muted)',
              borderColor: 'var(--tl-border)',
            }}
          >
            <span style={{ color: 'var(--tl-text-muted)' }}>
              Connect Gemini or Groq for AI analysis.
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => chrome.runtime.openOptionsPage()}
            >
              <Settings className="h-3 w-3" />
              Connect AI
            </Button>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span
              className="text-[11px] font-medium uppercase tracking-wider"
              style={{ color: 'var(--tl-text-muted)' }}
            >
              Sources ({verdict.evidence.length})
            </span>
            {onRetry && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRetry}
                title="Re-run fresh check"
              >
                <RefreshCw className="h-3 w-3" />
                Re-check
              </Button>
            )}
          </div>

          {verdict.evidence.length === 0 ? (
            <p
              className="rounded-lg border border-dashed p-3 text-xs"
              style={{
                borderColor: 'var(--tl-border)',
                color: 'var(--tl-text-muted)',
              }}
            >
              No matching records returned from Wikipedia, Fact Check Tools, or
              GDELT.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {verdict.evidence.map((item, idx) => (
                <SourceCard key={item.id} item={item} index={idx} />
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
