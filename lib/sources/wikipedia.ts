import { z } from 'zod';
import { fetchWithTimeout } from '../fetchWithTimeout';
import type { EvidenceSourceType } from '../types';

export interface RawEvidence {
  id: string;
  source: EvidenceSourceType;
  title: string;
  url: string;
  publisher?: string;
  publishedAt?: string;
  snippet: string;
  rating?: string;
}

const WikiSearchSchema = z.object({
  query: z
    .object({
      search: z
        .array(
          z.object({
            pageid: z.number(),
            title: z.string(),
            snippet: z.string().optional(),
          }),
        )
        .default([]),
    })
    .optional(),
});

const WikiExtractSchema = z.object({
  query: z
    .object({
      pages: z.record(
        z.string(),
        z.object({
          pageid: z.number().optional(),
          title: z.string(),
          extract: z.string().optional(),
          fullurl: z.string().optional(),
        }),
      ),
    })
    .optional(),
});

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function searchWikipedia(
  query: string,
  language = 'en',
): Promise<RawEvidence[]> {
  const lang = /^[a-z]{2,3}$/.test(language) ? language : 'en';
  const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query,
  )}&format=json&origin=*&srlimit=4`;

  const searchRes = await fetchWithTimeout(searchUrl);
  if (!searchRes.ok) {
    throw new Error(`Wikipedia returned HTTP ${searchRes.status}.`);
  }

  const searchParsed = WikiSearchSchema.safeParse(await searchRes.json());
  if (!searchParsed.success) {
    throw new Error('Wikipedia returned an invalid search response.');
  }
  const hits = searchParsed.data.query?.search ?? [];
  if (hits.length === 0) return [];

  const pageIds = hits.map((h) => h.pageid).join('|');
  const extractUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=4&pageids=${pageIds}&format=json&origin=*`;

  const extractRes = await fetchWithTimeout(extractUrl);
  if (!extractRes.ok) {
    throw new Error(`Wikipedia returned HTTP ${extractRes.status}.`);
  }
  const extractParsed = WikiExtractSchema.safeParse(await extractRes.json());
  if (!extractParsed.success) {
    throw new Error('Wikipedia returned an invalid article response.');
  }
  const pages = extractParsed.data.query?.pages ?? {};

  return hits.map((hit) => {
    const page = pages[String(hit.pageid)];
    const snippet =
      page?.extract?.trim() ||
      (hit.snippet ? stripHtml(hit.snippet) : 'Wikipedia article match.');
    const url =
      page?.fullurl ||
      `https://${lang}.wikipedia.org/?curid=${hit.pageid}`;

    return {
      id: `wiki-${hit.pageid}`,
      source: 'wikipedia' as const,
      title: page?.title || hit.title,
      url,
      publisher: 'Wikipedia',
      snippet: snippet.slice(0, 500),
    };
  });
}
