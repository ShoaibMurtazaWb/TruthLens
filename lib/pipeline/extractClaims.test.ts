import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractAtomicClaims } from './extractClaims';
import { DEFAULT_SETTINGS } from '../types';

describe('extractAtomicClaims', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not send article text to the provider without explicit opt-in', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const settings = {
      ...DEFAULT_SETTINGS,
      apiKey: 'configured-key',
    };

    const result = await extractAtomicClaims(
      'A news article',
      'The article has a factual sentence that contains enough characters to be considered by the fallback extraction.',
      settings,
    );

    expect(result.usedLlm).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
