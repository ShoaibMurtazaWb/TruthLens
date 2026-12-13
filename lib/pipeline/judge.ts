import { z } from 'zod';
import { chatJson } from '../providers/openai-compatible';
import type { RawEvidence } from '../sources/wikipedia';
import type { EvidenceItem, EvidenceStance, ProviderSettings } from '../types';

const LlmJudgeSchema = z.object({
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
  evidence: EvidenceItem[];
  explanation: string;
  usedLlm: boolean;
}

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

function fallbackJudge(claim: string, raw: RawEvidence[]): JudgeResult {
  const evidence: EvidenceItem[] = raw.map((item) => {
    if (item.source === 'factcheck') {
      const { stance, confidence } = classifyFactCheckRating(item.rating);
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
      evidence,
      usedLlm: false,
      explanation:
        'No matching records were found in Wikipedia, Google Fact Check Tools, or GDELT for this claim.',
    };
  }

  const fcCount = raw.filter((r) => r.source === 'factcheck').length;
  const wikiCount = raw.filter((r) => r.source === 'wikipedia').length;
  const gdeltCount = raw.filter((r) => r.source === 'gdelt').length;

  return {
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
): Promise<JudgeResult> {
  if (raw.length === 0) {
    return fallbackJudge(claim, raw);
  }

  const hasLlm = Boolean(settings.apiKey.trim() && settings.baseUrl.trim());
  if (!hasLlm) {
    return fallbackJudge(claim, raw);
  }

  const formattedSources = raw
    .map((item, idx) => {
      const ratingNote = item.rating ? ` | Rating: ${item.rating}` : '';
      return `[${idx}] (${item.source.toUpperCase()}${ratingNote}) ${item.title} — ${item.snippet}`;
    })
    .join('\n');

  const systemPrompt =
    'You are an evidence-grounded fact-checking judge. ' +
    'Evaluate each numbered source against the claim as "supports", "refutes", or "nei" (not enough information). ' +
    'Write a concise 2-3 sentence explanation that ONLY cites or quotes the retrieved snippets. ' +
    'Never use outside memory to declare a claim true or false if the snippets do not support it. ' +
    'Return strict JSON matching: {"assessments":[{"index":0,"stance":"supports|refutes|nei","confidence":0.85}],"explanation":"..."}';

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
      evidence,
      explanation: parsed.explanation,
      usedLlm: true,
    };
  } catch {
    return fallbackJudge(claim, raw);
  }
}
