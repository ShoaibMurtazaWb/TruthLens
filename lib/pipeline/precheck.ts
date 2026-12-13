import { z } from 'zod';
import { chatJson } from '../providers/openai-compatible';
import type { ClaimType, ProviderSettings } from '../types';

const AiPrecheckSchema = z.object({
  claimType: z.enum(['encyclopedic', 'current_event']).default('current_event'),
  initialAssessment: z
    .enum(['likely_true', 'likely_false', 'uncertain'])
    .default('uncertain'),
  confidence: z.number().min(0).max(1).default(0.5),
  searchQueries: z.array(z.string().min(2)).min(1).max(3),
  reasoning: z.string().min(1),
});

export interface AiPrecheckResult {
  claimType: ClaimType;
  initialAssessment: 'likely_true' | 'likely_false' | 'uncertain';
  confidence: number;
  searchQueries: string[];
  reasoning: string;
}

/**
 * Step 1: Send the raw user claim to the connected AI first to classify it,
 * form an initial assessment, and generate optimal search queries for evidence retrieval.
 */
export async function precheckClaimWithAi(
  claim: string,
  settings: ProviderSettings,
): Promise<AiPrecheckResult | null> {
  const hasLlm = Boolean(settings.apiKey.trim() && settings.baseUrl.trim());
  if (!hasLlm) return null;

  const systemPrompt =
    'You are the first-stage analyzer for a fact-checking assistant. ' +
    'Given a claim: ' +
    '1) Classify "claimType": "encyclopedic" for timeless facts/definitions/science/math (e.g. "Apple is a fruit", "Instagram is a fruit"), or "current_event" for recent news, rumors, death/health claims, or time-sensitive events. ' +
    '2) Give "initialAssessment": "likely_true", "likely_false", or "uncertain" with "confidence" (0.0-1.0). ' +
    '   For obvious encyclopedic truths or falsehoods, be decisive (0.90-1.0). For breaking news or unconfirmed rumors where live sources are needed, use "uncertain" unless well-established. ' +
    '3) Provide 1-2 concise "searchQueries" (e.g., ["Instagram"] or ["Imran Khan"]) to look up authoritative Wikipedia/news evidence. ' +
    '4) Write a brief 1-2 sentence "reasoning". ' +
    'Return strict JSON: {"claimType":"encyclopedic|current_event","initialAssessment":"likely_true|likely_false|uncertain","confidence":0.95,"searchQueries":["..."],"reasoning":"..."}';

  try {
    return await chatJson(
      settings,
      systemPrompt,
      `Claim: "${claim}"`,
      AiPrecheckSchema,
    );
  } catch {
    return null;
  }
}
