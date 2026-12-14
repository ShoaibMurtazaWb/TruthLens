import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../types';
import { analyzeImage, ImageAnalysisSchema } from './analyzeImage';

describe('analyzeImage input validation', () => {
  it('normalizes claim objects returned by vision models', () => {
    const result = ImageAnalysisSchema.parse({
      visibleText: 'A visible headline.',
      visualSummary: 'A street scene.',
      claims: [
        { claim: 'The event happened in Paris.' },
        { text: 'The image shows a bridge over the river.' },
        { statement: 'The sign says the museum opens at nine.' },
      ],
    });

    expect(result.claims).toEqual([
      'The event happened in Paris.',
      'The image shows a bridge over the river.',
      'The sign says the museum opens at nine.',
    ]);
  });

  it('rejects unsupported image data before contacting a provider', async () => {
    await expect(
      analyzeImage('data:image/svg+xml;base64,PHN2Zz4=', DEFAULT_SETTINGS),
    ).rejects.toThrow('Choose a PNG, JPEG, or WebP image smaller than 5 MB.');
  });

  it('rejects oversized image payloads', async () => {
    await expect(
      analyzeImage(
        `data:image/png;base64,${'A'.repeat(7_000_000)}`,
        DEFAULT_SETTINGS,
      ),
    ).rejects.toThrow('Choose a PNG, JPEG, or WebP image smaller than 5 MB.');
  });
});
