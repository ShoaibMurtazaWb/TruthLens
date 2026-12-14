import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../types';
import { judgeEvidence } from './judge';
import { rankEvidence } from './relevance';
import type { RawEvidence } from '../sources/wikipedia';

function source(title: string, snippet: string): RawEvidence {
  return {
    id: title,
    source: 'wikipedia',
    title,
    url: `https://example.test/${encodeURIComponent(title)}`,
    snippet,
  };
}

const relevanceBenchmark = [
  {
    claim: 'The Eiffel Tower is in Paris.',
    evidence: source(
      'Eiffel Tower',
      'The Eiffel Tower is a landmark located in Paris.',
    ),
  },
  {
    claim: 'Water boils at 100 degrees Celsius at sea level.',
    evidence: source(
      'Boiling point',
      'Water boils at 100 degrees Celsius at sea level.',
    ),
  },
  {
    claim: 'Google Plus was a social network.',
    evidence: source(
      'Google+',
      'Google+ was a social network operated by Google.',
    ),
  },
];

describe('evidence relevance benchmark', () => {
  it.each(relevanceBenchmark)(
    'keeps the expected topic result for "$claim"',
    ({ claim, evidence }) => {
      const ranked = rankEvidence(claim, [evidence]);

      expect(ranked.items).toHaveLength(1);
      expect(ranked.items[0]?.relevance).toBe('direct');
      expect(ranked.excludedCount).toBe(0);
    },
  );

  it('keeps a related product as context and excludes unrelated keyword matches', () => {
    const ranked = rankEvidence(
      'Students can get free Google Plus for a year.',
      [
        source('Google+', 'Google+ was a social network with several features.'),
        source('Adblock Plus', 'Adblock Plus is a free browser extension.'),
      ],
    );

    expect(
      ranked.items.map(({ item, relevance }) => [item.title, relevance]),
    ).toEqual([['Google+', 'context']]);
    expect(ranked.excludedCount).toBe(1);
  });

  it('does not send fully excluded results to judging', async () => {
    const result = await judgeEvidence(
      'Students can get free Google Plus for a year.',
      [source('Adblock Plus', 'Adblock Plus is a free browser extension.')],
      DEFAULT_SETTINGS,
    );

    expect(result.evidence).toHaveLength(0);
    expect(result.retrievedEvidenceCount).toBe(1);
    expect(result.excludedEvidenceCount).toBe(1);
  });
});
