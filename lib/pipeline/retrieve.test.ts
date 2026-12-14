import { afterEach, describe, expect, it, vi } from 'vitest';
import { retrieveEvidence } from './retrieve';
import { DEFAULT_SETTINGS } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('retrieveEvidence', () => {
  it('reports unavailable sources instead of treating failures as empty results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unavailable', { status: 503 })),
    );

    const result = await retrieveEvidence(
      'The moon is made of cheese',
      DEFAULT_SETTINGS,
    );

    expect(result.evidence).toHaveLength(0);
    expect(result.sourceStatuses).toEqual([
      {
        source: 'factcheck',
        status: 'not_configured',
        message: 'Add a Google Fact Check API key to search this source.',
      },
      {
        source: 'wikipedia',
        status: 'unavailable',
        message: 'Wikipedia returned HTTP 503.',
      },
      {
        source: 'gdelt',
        status: 'unavailable',
        message: 'GDELT returned HTTP 503.',
      },
    ]);
  });
});
