import { searchFactChecks } from '../sources/factcheck';
import { searchGdeltNews } from '../sources/gdelt';
import { searchWikipedia, type RawEvidence } from '../sources/wikipedia';
import type {
  EvidenceSourceStatus,
  ProviderSettings,
} from '../types';

export interface EvidenceRetrieval {
  evidence: RawEvidence[];
  sourceStatuses: EvidenceSourceStatus[];
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'that', 'this', 'these',
  'those', 'it', 'its', 'of', 'in', 'on', 'at', 'to', 'for', 'with',
  'by', 'from', 'as', 'and', 'or', 'but', 'if', 'about', 'into',
]);

function toSearchQuery(claim: string): string {
  const words = claim
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w.toLowerCase()));

  return (words.length >= 2 ? words.slice(0, 8) : claim.split(/\s+/).slice(0, 8)).join(' ');
}

function extractSubjectQuery(claim: string): string | null {
  const match = claim.match(
    /^([A-Z][\p{L}\p{N}\s'-]{1,40}?)\s+(?:is|are|was|were)\s+(?:a|an|the)\s+/u,
  );
  return match?.[1]?.trim() || null;
}

export async function retrieveEvidence(
  claim: string,
  settings: ProviderSettings,
  aiQueries?: string[],
): Promise<EvidenceRetrieval> {
  const query = toSearchQuery(claim);
  const subject = extractSubjectQuery(claim);
  const primaryWikiQuery = aiQueries?.[0]?.trim() || subject || query;
  const hasSecondaryWikiQuery =
    primaryWikiQuery.toLowerCase() !== query.toLowerCase();

  const [factChecks, wikiPrimary, wikiSecondary, gdelt] =
    await Promise.allSettled([
      settings.factCheckApiKey.trim()
        ? searchFactChecks(claim, settings.factCheckApiKey, settings.language)
        : Promise.resolve([]),
      searchWikipedia(primaryWikiQuery, settings.language),
      hasSecondaryWikiQuery
        ? searchWikipedia(query, settings.language)
        : Promise.resolve([]),
      searchGdeltNews(aiQueries?.[1]?.trim() || primaryWikiQuery || query),
    ]);

  const combined: RawEvidence[] = [];
  if (factChecks.status === 'fulfilled') combined.push(...factChecks.value);
  if (wikiPrimary.status === 'fulfilled') combined.push(...wikiPrimary.value);
  if (wikiSecondary.status === 'fulfilled') combined.push(...wikiSecondary.value);
  if (gdelt.status === 'fulfilled') combined.push(...gdelt.value);

  const wikiResults = [
    wikiPrimary,
    ...(hasSecondaryWikiQuery ? [wikiSecondary] : []),
  ];
  const wikiSuccesses = wikiResults.filter(
    (result) => result.status === 'fulfilled',
  ).length;
  const wikiFailures = wikiResults.filter((result) => result.status === 'rejected');
  const sourceStatuses: EvidenceSourceStatus[] = [
    settings.factCheckApiKey.trim()
      ? statusFor('factcheck', factChecks)
      : {
          source: 'factcheck',
          status: 'not_configured',
          message: 'Add a Google Fact Check API key to search this source.',
        },
    {
      source: 'wikipedia',
      status:
        wikiSuccesses === 0
          ? 'unavailable'
          : wikiFailures.length > 0
            ? 'partial'
            : 'available',
      message:
        wikiFailures.length > 0
          ? errorMessage(wikiFailures[0]?.reason)
          : undefined,
    },
    statusFor('gdelt', gdelt),
  ];

  // Deduplicate by URL
  const seen = new Set<string>();
  return {
    evidence: combined.filter((item) => {
      if (seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    }),
    sourceStatuses,
  };
}

function statusFor(
  source: EvidenceSourceStatus['source'],
  result: PromiseSettledResult<RawEvidence[]>,
): EvidenceSourceStatus {
  return result.status === 'fulfilled'
    ? { source, status: 'available' }
    : {
        source,
        status: 'unavailable',
        message: errorMessage(result.reason),
      };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'The source request failed.';
}
