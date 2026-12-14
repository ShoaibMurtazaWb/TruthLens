import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../types';
import { chatJsonWithImage } from './openai-compatible';
import { z } from 'zod';

describe('chatJsonWithImage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the prompt and image as a multimodal chat message', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await chatJsonWithImage(
      {
        ...DEFAULT_SETTINGS,
        apiKey: 'test-key',
      },
      'Analyze this image.',
      'Return JSON.',
      'data:image/png;base64,ZmFrZQ==',
      z.object({ ok: z.boolean() }),
    );

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(request.body));
    expect(body.messages[1].content).toEqual([
      { type: 'text', text: 'Return JSON.' },
      {
        type: 'image_url',
        image_url: { url: 'data:image/png;base64,ZmFrZQ==' },
      },
    ]);
  });
});
