import { z } from 'zod';
import { chatJson } from '../providers/openai-compatible';
import type { ClaimType, ProviderSettings } from '../types';

const AiPrecheckSchema = z.object({
  claimType: z.enum(['encyclopedic', 'current_event']).default('current_event'),
  searchQueries: z.array(z.string().min(2)).min(1).max(3),
});

export interface AiPrecheckResult {
  claimType: ClaimType;
  searchQueries: string[];
}

/**
 * Classify the claim and generate search queries; this stage does not assess truth.
 */
export async function precheckClaimWithAi(
  claim: string,
  settings: ProviderSettings,
): Promise<AiPrecheckResult | null> {
  const hasLlm = Boolean(settings.apiKey.trim() && settings.baseUrl.trim());
  if (!hasLlm) return null;

  const systemPrompt =
    'You are the search-query planner for a fact-checking assistant. ' +
    'Given a claim: ' +
    '1) Classify "claimType": "encyclopedic" for timeless facts/definitions/science/math (e.g. "Apple is a fruit", "Instagram is a fruit"), or "current_event" for recent news, rumors, death/health claims, or time-sensitive events. ' +
    '2) Provide 1-3 concise "searchQueries" (e.g., ["Instagram"] or ["Imran Khan"]) to look up relevant public evidence. ' +
    'Do not decide whether the claim is true or false. ' +
    'Return strict JSON: {"claimType":"encyclopedic|current_event","searchQueries":["..."]}';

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
