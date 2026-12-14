import { Readability } from '@mozilla/readability';
import type { ArticleExtract } from '../types';

export function parsePublicArticleUrl(input: string): URL {
  const trimmed = input.trim();
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error('Enter a valid article URL.');
  }

  const hostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  const isIpAddress =
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':');
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !hostname.includes('.') ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.lan') ||
    hostname.endsWith('.test') ||
    hostname.endsWith('.invalid') ||
    hostname.endsWith('.example') ||
    isIpAddress
  ) {
    throw new Error(
      'Use a public HTTPS article URL without credentials or a custom port.',
    );
  }

  url.hostname = hostname;
  return url;
}

export function extractArticleFromHtml(
  html: string,
  url: string,
): ArticleExtract | null {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const parsed = new Readability(document).parse();
  if (!parsed || !parsed.textContent?.trim()) return null;

  const textContent = parsed.textContent.replace(/\s+/g, ' ').trim();
  const wordCount = textContent.split(' ').filter(Boolean).length;
  if (wordCount < 40) return null;

  return {
    title: parsed.title || new URL(url).hostname,
    byline: parsed.byline || undefined,
    siteName:
      parsed.siteName || new URL(url).hostname.replace(/^www\./, ''),
    url,
    excerpt: parsed.excerpt || undefined,
    textContent: textContent.slice(0, 18000),
    wordCount,
  };
}
