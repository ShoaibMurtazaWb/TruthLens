import { z } from 'zod';
import { fetchWithTimeout } from '../fetchWithTimeout';
import type { RawEvidence } from './wikipedia';

const GdeltResponseSchema = z.object({
  articles: z
    .array(
      z.object({
        url: z.string().url(),
        title: z.string(),
        seendate: z.string().optional(),
        domain: z.string().optional(),
        language: z.string().optional(),
      }),
    )
    .default([]),
});

export async function searchGdeltNews(query: string): Promise<RawEvidence[]> {
  const clean = query
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length < 4) return [];

  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    clean,
  )}&mode=ArtList&maxrecords=5&format=json&sort=HybridRel`;

  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    throw new Error(`GDELT returned HTTP ${res.status}.`);
  }

  const text = await res.text();
  if (!text.trim().startsWith('{')) {
    throw new Error('GDELT returned an invalid response.');
  }

  let responseBody: unknown;
  try {
    responseBody = JSON.parse(text);
  } catch {
    throw new Error('GDELT returned an invalid response.');
  }
  const parsed = GdeltResponseSchema.safeParse(responseBody);
  if (!parsed.success) {
    throw new Error('GDELT returned an invalid response.');
  }

  return parsed.data.articles.slice(0, 5).map((art, idx) => ({
    id: `gdelt-${idx}-${art.url.slice(-12)}`,
    source: 'gdelt',
    title: art.title,
    url: art.url,
    publisher: art.domain || 'News outlet',
    publishedAt: art.seendate,
    snippet: `News mention from ${art.domain || 'GDELT index'}: "${art.title}"`,
  }));
}
