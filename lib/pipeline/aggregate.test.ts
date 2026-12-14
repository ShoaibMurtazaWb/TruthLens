import { describe, expect, it } from 'vitest';
import { aggregateVerdict } from './aggregate';
import { judgeEvidence } from './judge';
import { DEFAULT_SETTINGS, type EvidenceItem } from '../types';

const settings = {
  ...DEFAULT_SETTINGS,
  apiKey: 'test-key',
};

function evidence(
  source: EvidenceItem['source'],
  stance: EvidenceItem['stance'],
  confidence: number,
): EvidenceItem {
  return {
    id: `${source}-${stance}`,
    source,
    title: 'Evidence title',
    url: `https://example.com/${source}-${stance}`,
    snippet: 'Evidence snippet',
    stance,
    confidence,
  };
}

describe('aggregateVerdict', () => {
  it('does not turn a confident model precheck into a verdict without source evidence', async () => {
    const judged = await judgeEvidence(
      'A checkable claim',
      [],
      settings,
      {
        claimType: 'encyclopedic',
        searchQueries: ['claim'],
      },
    );

    const verdict = aggregateVerdict(
      'claim-id',
      'A checkable claim',
      judged.evidence,
      judged.explanation,
      judged.usedLlm,
      judged.claimType,
    );

    expect(verdict.verdict).toBe('unverified');
    expect(verdict.evidence).toHaveLength(0);
    expect(verdict.explanation).toContain('cannot be determined');
  });

  it('marks substantial opposing evidence as mixed', () => {
    const verdict = aggregateVerdict(
      'claim-id',
      'A disputed claim',
      [
        evidence('factcheck', 'supports', 0.8),
        evidence('wikipedia', 'refutes', 0.9),
      ],
      'Sources disagree.',
      true,
    );

    expect(verdict.verdict).toBe('mixed');
  });

  it('can support a claim when a strong retrieved source directly supports it', () => {
    const verdict = aggregateVerdict(
      'claim-id',
      'A stable encyclopedic claim',
      [evidence('wikipedia', 'supports', 0.95)],
      'The source supports the claim.',
      true,
      'encyclopedic',
    );

    expect(verdict.verdict).toBe('supported');
  });

  it('does not count context-only items toward a verdict', () => {
    const verdict = aggregateVerdict(
      'claim-id',
      'A checkable claim',
      [
        {
          ...evidence('wikipedia', 'supports', 1),
          relevance: 'context',
        },
      ],
      'Only related context was found.',
      true,
    );

    expect(verdict.verdict).toBe('unverified');
  });

  it('preserves source availability on the verdict', () => {
    const statuses = [
      { source: 'wikipedia' as const, status: 'unavailable' as const, message: 'HTTP 503' },
    ];

    const verdict = aggregateVerdict(
      'claim-id',
      'A claim',
      [],
      'No evidence.',
      false,
      'current_event',
      statuses,
    );

    expect(verdict.sourceStatuses).toEqual(statuses);
  });
});
