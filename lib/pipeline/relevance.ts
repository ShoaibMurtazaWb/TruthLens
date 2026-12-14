import type { RawEvidence } from '../sources/wikipedia';
import type { EvidenceRelevance } from '../types';

export interface RankedEvidence {
  item: RawEvidence;
  relevance: EvidenceRelevance;
  score: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'that', 'this', 'these',
  'those', 'it', 'its', 'of', 'in', 'on', 'at', 'to', 'for', 'with',
  'by', 'from', 'as', 'and', 'or', 'but', 'if', 'about', 'into',
  'can', 'could', 'would', 'should', 'get', 'gets', 'got', 'plus',
]);

function terms(text: string): Set<string> {
  return new Set(
    text
      .replace(/google\s*\+/gi, 'google plus')
      .replace(/\+/g, ' plus ')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((term) => term.length >= 3 && !STOP_WORDS.has(term)),
  );
}

export function rankEvidence(
  claim: string,
  evidence: RawEvidence[],
): { items: RankedEvidence[]; excludedCount: number } {
  const claimTerms = terms(claim);
  if (claimTerms.size === 0) {
    return {
      items: evidence.map((item) => ({
        item,
        relevance: 'context',
        score: 0,
      })),
      excludedCount: 0,
    };
  }

  const ranked: RankedEvidence[] = [];
  for (const item of evidence) {
    const titleTerms = terms(item.title);
    const contentTerms = terms(`${item.title} ${item.snippet}`);
    const titleMatches = [...claimTerms].filter((term) =>
      titleTerms.has(term),
    ).length;
    const matchedTerms = [...claimTerms].filter((term) =>
      contentTerms.has(term),
    ).length;
    const coverage = matchedTerms / claimTerms.size;
    const isDirect = claimTerms.size > 1 && (coverage >= 0.5 || titleMatches >= 2);
    const isContext = titleMatches > 0 || matchedTerms >= 2 || coverage >= 0.3;

    if (!isDirect && !isContext) continue;

    ranked.push({
      item,
      relevance: isDirect ? 'direct' : 'context',
      score: coverage + titleMatches / claimTerms.size / 4,
    });
  }

  ranked.sort(
    (left, right) =>
      Number(right.relevance === 'direct') -
        Number(left.relevance === 'direct') ||
      right.score - left.score,
  );

  return {
    items: ranked,
    excludedCount: evidence.length - ranked.length,
  };
}
