import { z } from 'zod';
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

  try {
    const res = await fetch(url);
    if (!res.ok) return [];

    const text = await res.text();
    if (!text.trim().startsWith('{')) return [];

    const parsed = GdeltResponseSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return [];

    return parsed.data.articles.slice(0, 5).map((art, idx) => ({
      id: `gdelt-${idx}-${art.url.slice(-12)}`,
      source: 'gdelt',
      title: art.title,
      url: art.url,
      publisher: art.domain || 'News outlet',
      publishedAt: art.seendate,
      snippet: `News mention from ${art.domain || 'GDELT index'}: "${art.title}"`,
    }));
  } catch {
    return [];
  }
}
