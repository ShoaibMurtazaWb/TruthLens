import { z } from 'zod';
import { chatJson } from '../providers/openai-compatible';
import type { ExtractedClaim, ProviderSettings } from '../types';

const ExtractedClaimsSchema = z.object({
  claims: z.array(z.string().min(8)).max(8),
});

function fallbackSplitClaims(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 260);

  // Score sentences that look like factual assertions (numbers, capitalized names, dates)
  const scored = sentences.map((s) => {
    let score = 0;
    if (/\d/.test(s)) score += 2;
    if (/[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+/.test(s)) score += 2;
    if (/\b(said|announced|confirmed|reported|died|elected|launched|banned|signed|won)\b/i.test(s)) {
      score += 1.5;
    }
    if (/[?]$/.test(s) || /^(I think|In my opinion|Subscribe|Sign up)/i.test(s)) {
      score -= 3;
    }
    return { s, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((item) => item.s);
}

export async function extractAtomicClaims(
  title: string,
  textContent: string,
  settings: ProviderSettings,
  allowLlm = false,
): Promise<{ claims: ExtractedClaim[]; usedLlm: boolean }> {
  const hasLlm =
    allowLlm && Boolean(settings.apiKey.trim() && settings.baseUrl.trim());

  if (hasLlm) {
    try {
      const systemPrompt =
        'You extract 1 to 8 atomic, objectively checkable factual claims from a news article. ' +
        'Drop opinions, ads, calls-to-action, and vague speculation. ' +
        'Return strict JSON: {"claims": ["claim 1", "claim 2"]}.';

      const userPrompt = `Article title: ${title}\n\nArticle text:\n${textContent.slice(
        0,
        9000,
      )}`;

      const parsed = await chatJson(
        settings,
        systemPrompt,
        userPrompt,
        ExtractedClaimsSchema,
      );

      if (parsed.claims.length > 0) {
        return {
          usedLlm: true,
          claims: parsed.claims.map((text, idx) => ({
            id: `claim-${Date.now()}-${idx}`,
            text: text.trim(),
            selected: idx < 5,
          })),
        };
      }
    } catch {
      // Fall back to deterministic extraction if LLM fails
    }
  }

  const fallback = fallbackSplitClaims(textContent);
  return {
    usedLlm: false,
    claims: fallback.map((text, idx) => ({
      id: `claim-${Date.now()}-${idx}`,
      text,
      selected: idx < 5,
    })),
  };
}
