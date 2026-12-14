import { z } from 'zod';
import { fetchWithTimeout } from '../fetchWithTimeout';
import type { RawEvidence } from './wikipedia';

const FactCheckResponseSchema = z.object({
  claims: z
    .array(
      z.object({
        text: z.string().optional(),
        claimant: z.string().optional(),
        claimReview: z
          .array(
            z.object({
              publisher: z
                .object({
                  name: z.string().optional(),
                  site: z.string().optional(),
                })
                .optional(),
              url: z.string().url(),
              title: z.string().optional(),
              reviewDate: z.string().optional(),
              textualRating: z.string().optional(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});

export async function searchFactChecks(
  query: string,
  apiKey: string,
  language = 'en',
): Promise<RawEvidence[]> {
  const key = apiKey.trim();
  if (!key) return [];

  const url = `https://factchecktools.googleapis.com/v1alpha1/claims:search?query=${encodeURIComponent(
    query,
  )}&languageCode=${encodeURIComponent(language)}&pageSize=5&key=${encodeURIComponent(
    key,
  )}`;

  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    throw new Error(`Fact Check Tools returned HTTP ${res.status}.`);
  }

  const parsed = FactCheckResponseSchema.safeParse(await res.json());
  if (!parsed.success) {
    throw new Error('Fact Check Tools returned an invalid response.');
  }

  const items: RawEvidence[] = [];
  parsed.data.claims.forEach((claimObj, idx) => {
    const review = claimObj.claimReview[0];
    if (!review) return;

    const rating = review.textualRating?.trim();
    const publisher =
      review.publisher?.name || review.publisher?.site || 'Fact Checker';
    const claimText = claimObj.text ? `Claim reviewed: "${claimObj.text}". ` : '';
    const ratingText = rating ? `Rating: ${rating}.` : '';

    items.push({
      id: `fc-${idx}-${review.url.slice(-12)}`,
      source: 'factcheck',
      title: review.title || claimObj.text || 'Fact-check review',
      url: review.url,
      publisher,
      publishedAt: review.reviewDate,
      rating,
      snippet: `${claimText}${ratingText}`.trim() || 'Published fact-check review.',
    });
  });

  return items;
}
