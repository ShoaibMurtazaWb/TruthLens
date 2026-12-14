import type { ProviderSettings } from '../types';

export const CACHE_TTL_MS = 60 * 60 * 1000;
export const CURRENT_EVENT_CACHE_TTL_MS = 5 * 60 * 1000;

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export async function makeVerdictCacheKey(
  claim: string,
  settings: ProviderSettings,
): Promise<string> {
  const apiKeyFingerprint = await sha256(settings.apiKey.trim());
  const factCheckKeyFingerprint = await sha256(
    settings.factCheckApiKey.trim(),
  );
  const cacheContext = JSON.stringify({
    version: 2,
    claim: claim.trim().toLowerCase().replace(/\s+/g, ' '),
    preset: settings.preset,
    baseUrl: settings.baseUrl.trim().replace(/\/+$/, ''),
    model: settings.model.trim(),
    language: settings.language,
    apiKeyFingerprint,
    factCheckKeyFingerprint,
  });
  return `tl_cache_${await sha256(cacheContext)}`;
}

export function getVerdictCacheTtlMs(claim: string): number {
  return /\b(19\d\d|20\d\d|today|yesterday|recently|died|dead|killed|arrested|elected|announced|confirmed|launched|banned|signed|won|resigned|war|lockdown)\b/i.test(
    claim,
  )
    ? CURRENT_EVENT_CACHE_TTL_MS
    : CACHE_TTL_MS;
}
