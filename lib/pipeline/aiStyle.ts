import type { AiStyleSignal } from '../types';

const AI_PHRASES = [
  'delve into',
  'in conclusion',
  'it is important to note',
  'it is worth noting',
  'tapestry of',
  'testament to',
  'moreover,',
  'furthermore,',
  'on the other hand,',
  'in today’s fast-paced',
  'in today\'s fast-paced',
  'plays a crucial role',
  'underscores the importance',
];

/**
 * Lightweight secondary heuristic for writing style.
 * Not a standalone "fake news" detector — only a subtle reading cue.
 */
export function estimateAiStyleSignal(text: string): AiStyleSignal {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);

  if (sentences.length < 5) {
    return {
      label: 'human-like',
      score: 0.2,
      reason: 'Short text; insufficient structural signal for style analysis.',
    };
  }

  const lengths = sentences.map((s) => s.split(/\s+/).length);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance =
    lengths.reduce((sum, len) => sum + (len - mean) ** 2, 0) / lengths.length;
  const stdDev = Math.sqrt(variance);

  // Low burstiness (very uniform sentence lengths) is a weak AI-style indicator
  const uniformityScore = stdDev < 4.5 ? 0.35 : stdDev < 7 ? 0.2 : 0.05;

  const lower = text.toLowerCase();
  const phraseHits = AI_PHRASES.filter((p) => lower.includes(p)).length;
  const phraseScore = Math.min(0.55, phraseHits * 0.14);

  const score = Math.min(0.95, Number((uniformityScore + phraseScore).toFixed(2)));

  if (score >= 0.6) {
    return {
      label: 'likely-ai-assisted',
      score,
      reason: 'Uniform sentence cadence and common LLM transition phrasing.',
    };
  }
  if (score >= 0.35) {
    return {
      label: 'mixed',
      score,
      reason: 'Some uniform phrasing; could be edited or AI-assisted.',
    };
  }
  return {
    label: 'human-like',
    score,
    reason: 'Natural sentence-length variation.',
  };
}
