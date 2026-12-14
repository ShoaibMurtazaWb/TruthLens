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
  EvidenceSourceStatus,
  EvidenceStance,
  VerdictType,
} from '../../../lib/types';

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
    subtitle: 'Retrieved sources support this claim',
    color: 'var(--tl-supported)',
    bg: 'var(--tl-supported-bg)',
    Icon: CheckCircle2,
  },
  refuted: {
    label: 'Likely False',
    subtitle: 'Retrieved sources contradict this claim',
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

const SOURCE_STATUS_LABEL: Record<EvidenceSourceStatus['status'], string> = {
  available: 'Searched',
  partial: 'Partially searched',
  unavailable: 'Unavailable',
  not_configured: 'Not configured',
};

function EvidenceCounts({ verdict }: { verdict: ClaimVerdict }) {
  const relevantEvidence = verdict.evidence.filter(
    (item) => item.relevance !== 'context',
  );
  const contextCount = verdict.evidence.length - relevantEvidence.length;
  const supporting = relevantEvidence.filter(
    (item) => item.stance === 'supports',
  ).length;
  const refuting = relevantEvidence.filter(
    (item) => item.stance === 'refutes',
  ).length;
  const retrievedCount =
    verdict.retrievedEvidenceCount ?? verdict.evidence.length;
  const excludedCount =
    verdict.excludedEvidenceCount ??
    Math.max(0, retrievedCount - verdict.evidence.length);

  return (
    <div className="mt-1 text-[10px]" style={{ color: 'var(--tl-text-muted)' }}>
      <p>
        {supporting} direct support · {refuting} direct refutation ·{' '}
        {contextCount} context
      </p>
      <p>
        {retrievedCount} search results · {relevantEvidence.length} relevant ·{' '}
        {excludedCount} low-relevance hidden
      </p>
    </div>
  );
}

function SourceCard({ item, index }: { item: EvidenceItem; index: number }) {
  const stanceMeta =
    item.relevance === 'context' ? STANCE_LABEL.nei : STANCE_LABEL[item.stance];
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
  const relevantEvidence = verdict.evidence.filter(
    (item) => item.relevance !== 'context',
  );
  const contextEvidence = verdict.evidence.filter(
    (item) => item.relevance === 'context',
  );
  const retrievedCount =
    verdict.retrievedEvidenceCount ?? verdict.evidence.length;
  const excludedCount =
    verdict.excludedEvidenceCount ??
    Math.max(0, retrievedCount - verdict.evidence.length);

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

        </div>
        <EvidenceCounts verdict={verdict} />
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
          {verdict.sourceStatuses && verdict.sourceStatuses.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5" aria-label="Evidence source status">
              {verdict.sourceStatuses.map((source) => (
                <span
                  key={source.source}
                  className="rounded px-1.5 py-0.5 text-[10px]"
                  title={source.message}
                  style={{
                    backgroundColor: 'var(--tl-surface-muted)',
                    color:
                      source.status === 'unavailable'
                        ? 'var(--tl-refuted)'
                        : 'var(--tl-text-muted)',
                  }}
                >
                  {SOURCE_LABEL[source.source]}: {SOURCE_STATUS_LABEL[source.status]}
                </span>
              ))}
            </div>
          )}
          <div className="mb-2 flex items-center justify-between">
            <span
              className="text-[11px] font-medium uppercase tracking-wider"
              style={{ color: 'var(--tl-text-muted)' }}
            >
              Evidence results ({relevantEvidence.length} relevant /{' '}
              {retrievedCount} returned)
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

          {relevantEvidence.length === 0 ? (
            <p
              className="rounded-lg border border-dashed p-3 text-xs"
              style={{
                borderColor: 'var(--tl-border)',
                color: 'var(--tl-text-muted)',
              }}
            >
              {contextEvidence.length > 0
                ? 'No sources directly address this claim. Related context is available below.'
                : excludedCount > 0
                  ? `No results matched closely enough. ${excludedCount} low-relevance result(s) were hidden.`
                  : verdict.sourceStatuses?.some(
                      (source) =>
                        source.status === 'unavailable' ||
                        source.status === 'partial',
                    )
                    ? 'Some evidence sources could not be searched. Results may be incomplete.'
                    : 'No matching records were found in the sources that were searched.'}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {relevantEvidence.map((item, idx) => (
                <SourceCard key={item.id} item={item} index={idx} />
              ))}
            </div>
          )}
          {contextEvidence.length > 0 && (
            <details
              className="mt-2 rounded-lg border p-2.5"
              style={{ borderColor: 'var(--tl-border)' }}
            >
              <summary
                className="cursor-pointer text-xs font-medium"
                style={{ color: 'var(--tl-text-muted)' }}
              >
                Related context ({contextEvidence.length})
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                {contextEvidence.map((item, idx) => (
                  <SourceCard key={item.id} item={item} index={idx} />
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
    </Card>
  );
}
