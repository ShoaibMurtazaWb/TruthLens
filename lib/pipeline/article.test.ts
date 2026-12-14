import { describe, expect, it } from 'vitest';
import { parsePublicArticleUrl } from './article';

describe('parsePublicArticleUrl', () => {
  it('accepts public HTTPS URLs and adds HTTPS when omitted', () => {
    expect(parsePublicArticleUrl('example.com/story').href).toBe(
      'https://example.com/story',
    );
  });

  it.each([
    'http://example.com/story',
    'https://localhost/story',
    'https://localhost./story',
    'https://example.test/story',
    'https://192.168.1.1/story',
    'https://user:pass@example.com/story',
    'https://example.com:8443/story',
  ])('rejects unsafe article URL %s', (url) => {
    expect(() => parsePublicArticleUrl(url)).toThrow();
  });
});
