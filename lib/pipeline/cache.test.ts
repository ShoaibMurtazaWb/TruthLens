import { describe, expect, it } from 'vitest';
import {
  getVerdictCacheTtlMs,
  makeVerdictCacheKey,
  CACHE_TTL_MS,
  CURRENT_EVENT_CACHE_TTL_MS,
} from './cache';
import { DEFAULT_SETTINGS } from '../types';

describe('verdict cache', () => {
  it('normalizes claim whitespace and case', async () => {
    const first = await makeVerdictCacheKey('  Claim   text ', DEFAULT_SETTINGS);
    const second = await makeVerdictCacheKey('claim text', DEFAULT_SETTINGS);

    expect(first).toBe(second);
  });

  it('separates cached results by provider settings and credentials', async () => {
    const original = await makeVerdictCacheKey('Claim text', DEFAULT_SETTINGS);
    const differentLanguage = await makeVerdictCacheKey(
      'Claim text',
      { ...DEFAULT_SETTINGS, language: 'es' },
    );
    const differentKey = await makeVerdictCacheKey(
      'Claim text',
      { ...DEFAULT_SETTINGS, apiKey: 'rotated-key' },
    );

    expect(differentLanguage).not.toBe(original);
    expect(differentKey).not.toBe(original);
  });

  it('expires time-sensitive claims sooner than evergreen claims', () => {
    expect(getVerdictCacheTtlMs('A claim about the Eiffel Tower')).toBe(CACHE_TTL_MS);
    expect(getVerdictCacheTtlMs('A claim announced today')).toBe(
      CURRENT_EVENT_CACHE_TTL_MS,
    );
  });
});
