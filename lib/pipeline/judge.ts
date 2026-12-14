import { z } from 'zod';
import { chatJson } from '../providers/openai-compatible';
import type { RawEvidence } from '../sources/wikipedia';
import type {
  ClaimType,
  EvidenceItem,
  EvidenceStance,
  ProviderSettings,
} from '../types';
import type { AiPrecheckResult } from './precheck';

const LlmJudgeSchema = z.object({
  claimType: z.enum(['encyclopedic', 'current_event']).default('current_event'),
  assessments: z.array(
    z.object({
      index: z.number().int().min(0),
      stance: z.enum(['supports', 'refutes', 'nei']),
      confidence: z.number().min(0).max(1),
    }),
  ),
  explanation: z.string().min(1),
});

export interface JudgeResult {
  claimType: ClaimType;
  evidence: EvidenceItem[];
  explanation: string;
  usedLlm: boolean;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'that', 'this', 'these',
  'those', 'it', 'its', 'of', 'in', 'on', 'at', 'to', 'for', 'with',
  'by', 'from', 'as', 'and', 'or', 'but', 'if', 'about', 'into',
]);

const TIME_SENSITIVE_PATTERN =
  /\b(19\d\d|20\d\d|today|yesterday|recently|died|dead|killed|arrested|elected|announced|confirmed|launched|banned|signed|won|resigned|war|lockdown)\b/i;

function classifyFactCheckRating(rating?: string): {
  stance: EvidenceStance;
  confidence: number;
} {
  if (!rating) return { stance: 'nei', confidence: 0.4 };
  const lower = rating.toLowerCase();

  if (
    /\b(false|fake|pants on fire|incorrect|hoax|fabricated|misleading|unfounded|mostly false)\b/.test(
      lower,
    )
  ) {
    return { stance: 'refutes', confidence: 0.9 };
  }
  if (/\b(true|correct|accurate|verified|mostly true)\b/.test(lower)) {
    return { stance: 'supports', confidence: 0.9 };
  }
  return { stance: 'nei', confidence: 0.55 };
}

function matchWikipediaFallback(
  claim: string,
  item: RawEvidence,
): { stance: EvidenceStance; confidence: number } {
  const isDeathClaim = /\b(died|dead|passed away|was killed)\b/i.test(claim);
  if (isDeathClaim) {
    const snippet = item.snippet;
    // Living Wikipedia biographies typically state "(born <date>) is a ..." without a death date
    const looksAlive =
      /\bborn\b/i.test(snippet) &&
      /\bis (?:a|an|the)\b/i.test(snippet) &&
      !/\b(died|was a|deceased|assassinated on)\b/i.test(snippet);
    if (looksAlive) {
      return { stance: 'refutes', confidence: 0.88 };
    }
  }

  if (TIME_SENSITIVE_PATTERN.test(claim)) {
    return { stance: 'nei', confidence: 0.45 };
  }

  const tokens = claim
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  if (tokens.length < 2) {
    return { stance: 'nei', confidence: 0.45 };
  }

  const haystack = `${item.title} ${item.snippet}`.toLowerCase();
  const matched = tokens.filter((t) => haystack.includes(t));
  const coverage = matched.length / tokens.length;

  // Negation guard so "Apples are not fruits" isn't auto-supported
  const hasNegation = /\b(not|never|no|false|myth)\b/i.test(claim);
  if (!hasNegation && coverage >= 0.85) {
    return { stance: 'supports', confidence: 0.9 };
  }

  return { stance: 'nei', confidence: 0.45 };
}

function fallbackJudge(claim: string, raw: RawEvidence[]): JudgeResult {
  const isEncyclopedic = !TIME_SENSITIVE_PATTERN.test(claim);

  const evidence: EvidenceItem[] = raw.map((item) => {
    if (item.source === 'factcheck') {
      const { stance, confidence } = classifyFactCheckRating(item.rating);
      return { ...item, stance, confidence };
    }
    if (item.source === 'wikipedia') {
      const { stance, confidence } = matchWikipediaFallback(claim, item);
      return { ...item, stance, confidence };
    }
    return {
      ...item,
      stance: 'nei',
      confidence: 0.45,
    };
  });

  if (raw.length === 0) {
    return {
      claimType: isEncyclopedic ? 'encyclopedic' : 'current_event',
      evidence,
      usedLlm: false,
      explanation:
        'No evidence was returned from the source requests. This does not establish whether the claim is true or false.',
    };
  }

  const wikiSupport = evidence.find(
    (e) => e.source === 'wikipedia' && e.stance === 'supports',
  );
  if (wikiSupport) {
    return {
      claimType: 'encyclopedic',
      evidence,
      usedLlm: false,
      explanation: `Wikipedia entry "${wikiSupport.title}" aligns with this statement: ${wikiSupport.snippet.slice(
        0,
        180,
      )}`,
    };
  }

  const wikiRefute = evidence.find(
    (e) => e.source === 'wikipedia' && e.stance === 'refutes',
  );
  if (wikiRefute) {
    return {
      claimType: 'current_event',
      evidence,
      usedLlm: false,
      explanation: `Wikipedia entry "${wikiRefute.title}" refers to the subject in the present tense ("is a..."), which contradicts the claim: ${wikiRefute.snippet.slice(
        0,
        180,
      )}`,
    };
  }

  const fcCount = raw.filter((r) => r.source === 'factcheck').length;
  const wikiCount = raw.filter((r) => r.source === 'wikipedia').length;
  const gdeltCount = raw.filter((r) => r.source === 'gdelt').length;

  return {
    claimType: isEncyclopedic ? 'encyclopedic' : 'current_event',
    evidence,
    usedLlm: false,
    explanation:
      `Retrieved ${raw.length} public source(s) (${fcCount} fact-check, ${wikiCount} Wikipedia, ${gdeltCount} news). ` +
      'Add an LLM API key in Options to synthesize claim-level NLI verdicts across all snippets.',
  };
}

export async function judgeEvidence(
  claim: string,
  raw: RawEvidence[],
  settings: ProviderSettings,
  precheck?: AiPrecheckResult | null,
): Promise<JudgeResult> {
  const hasLlm = Boolean(settings.apiKey.trim() && settings.baseUrl.trim());
  if (!hasLlm) {
    return fallbackJudge(claim, raw);
  }

  if (raw.length === 0) {
    const result = fallbackJudge(claim, raw);
    return {
      ...result,
      claimType: precheck?.claimType ?? result.claimType,
      usedLlm: Boolean(precheck),
      explanation:
        'No evidence was returned for this claim, so its truth cannot be determined from the available sources.',
    };
  }

  const formattedSources = raw
    .map((item, idx) => {
      const ratingNote = item.rating ? ` | Rating: ${item.rating}` : '';
      return `[${idx}] (${item.source.toUpperCase()}${ratingNote}) ${item.title} — ${item.snippet}`;
    })
    .join('\n');

  const systemPrompt =
    'You are an evidence-grounded fact-checking judge. ' +
    'First classify "claimType": "encyclopedic" for timeless general/scientific/geographical definitions (e.g., "Apple is a fruit", "Water boils at 100°C"), or "current_event" for recent news, rumors, death/health claims, or time-sensitive events. ' +
    'Evaluate each numbered source against the claim as "supports", "refutes", or "nei" (not enough information). ' +
    'For "encyclopedic" claims, a single authoritative Wikipedia snippet that confirms the fact should be marked "supports" with high confidence (0.95-1.0), and a Wikipedia snippet that defines the subject as something incompatible (e.g., defining Instagram as a social networking service refutes "Instagram is a fruit") should be marked "refutes" with high confidence (0.95-1.0); mark unrelated news mentions as "nei" without penalizing the claim. ' +
    'For "current_event" claims, strictly require direct corroboration or refutation in the retrieved snippets. ' +
    'Write a concise 2-3 sentence explanation that ONLY cites or quotes the retrieved snippets. ' +
    'Return strict JSON matching: {"claimType":"encyclopedic|current_event","assessments":[{"index":0,"stance":"supports|refutes|nei","confidence":0.95}],"explanation":"..."}';

  const userPrompt = `Claim: "${claim}"\n\nRetrieved evidence:\n${formattedSources}`;

  try {
    const parsed = await chatJson(
      settings,
      systemPrompt,
      userPrompt,
      LlmJudgeSchema,
    );

    const byIndex = new Map(parsed.assessments.map((a) => [a.index, a]));
    const evidence: EvidenceItem[] = raw.map((item, idx) => {
      const assessment = byIndex.get(idx);
      return {
        ...item,
        stance: assessment?.stance ?? 'nei',
        confidence: assessment?.confidence ?? 0.4,
      };
    });

    return {
      claimType: parsed.claimType,
      evidence,
      explanation: parsed.explanation,
      usedLlm: true,
    };
  } catch {
    return fallbackJudge(claim, raw);
  }
}
