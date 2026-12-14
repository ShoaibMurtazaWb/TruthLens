import { z } from 'zod';
import { fetchWithTimeout } from '../fetchWithTimeout';
import type { ProviderSettings } from '../types';

const ChatCompletionResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
        }),
      }),
    )
    .min(1),
});

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function chatJson<T>(
  settings: ProviderSettings,
  systemPrompt: string,
  userPrompt: string,
  schema: z.ZodType<T>,
): Promise<T> {
  return requestChatJson(settings, systemPrompt, userPrompt, schema);
}

export async function chatJsonWithImage<T>(
  settings: ProviderSettings,
  systemPrompt: string,
  userPrompt: string,
  imageDataUrl: string,
  schema: z.ZodType<T>,
): Promise<T> {
  return requestChatJson(
    settings,
    systemPrompt,
    [
      { type: 'text', text: userPrompt },
      { type: 'image_url', image_url: { url: imageDataUrl } },
    ],
    schema,
  );
}

async function requestChatJson<T>(
  settings: ProviderSettings,
  systemPrompt: string,
  userContent:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      >,
  schema: z.ZodType<T>,
): Promise<T> {
  const baseUrl = normalizeBaseUrl(settings.baseUrl);
  const apiKey = settings.apiKey.trim();
  if (!baseUrl || !apiKey) {
    throw new Error('LLM provider Base URL and API Key are required.');
  }

  const res = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model.trim(),
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  }, 30_000);

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `LLM request failed (${res.status}): ${errText.slice(0, 200) || res.statusText}`,
    );
  }

  const data = ChatCompletionResponseSchema.parse(await res.json());
  const content = data.choices[0]?.message?.content;
  if (!content) {
    throw new Error('LLM returned an empty response.');
  }

  const jsonStr = extractJsonText(content);
  const parsedJson = JSON.parse(jsonStr) as unknown;
  return schema.parse(parsedJson);
}

export async function testProviderConnection(
  settings: ProviderSettings,
): Promise<string> {
  const schema = z.object({ ok: z.boolean() });
  const result = await chatJson(
    settings,
    'Respond strictly with valid JSON: {"ok": true}.',
    'Ping.',
    schema,
  );
  if (!result.ok) {
    throw new Error('Unexpected response from provider.');
  }
  return `Connected to ${settings.model} successfully.`;
}
