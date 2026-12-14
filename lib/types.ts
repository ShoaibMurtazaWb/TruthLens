import { z } from 'zod';

export const VerdictTypeSchema = z.enum([
  'supported',
  'refuted',
  'mixed',
  'unverified',
]);
export type VerdictType = z.infer<typeof VerdictTypeSchema>;

export const EvidenceSourceTypeSchema = z.enum([
  'factcheck',
  'wikipedia',
  'gdelt',
]);
export type EvidenceSourceType = z.infer<typeof EvidenceSourceTypeSchema>;

export const EvidenceStanceSchema = z.enum(['supports', 'refutes', 'nei']);
export type EvidenceStance = z.infer<typeof EvidenceStanceSchema>;

export const EvidenceRelevanceSchema = z.enum(['direct', 'context']);
export type EvidenceRelevance = z.infer<typeof EvidenceRelevanceSchema>;

export const EvidenceSourceStatusSchema = z.object({
  source: EvidenceSourceTypeSchema,
  status: z.enum(['available', 'partial', 'unavailable', 'not_configured']),
  message: z.string().optional(),
});
export type EvidenceSourceStatus = z.infer<typeof EvidenceSourceStatusSchema>;

export const EvidenceItemSchema = z.object({
  id: z.string(),
  source: EvidenceSourceTypeSchema,
  title: z.string(),
  url: z.string().url(),
  publisher: z.string().optional(),
  publishedAt: z.string().optional(),
  snippet: z.string(),
  stance: EvidenceStanceSchema,
  relevance: EvidenceRelevanceSchema.optional(),
  confidence: z.number().min(0).max(1),
  rating: z.string().optional(),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const ClaimTypeSchema = z.enum(['encyclopedic', 'current_event']);
export type ClaimType = z.infer<typeof ClaimTypeSchema>;

export const ClaimVerdictSchema = z.object({
  id: z.string(),
  claim: z.string(),
  verdict: VerdictTypeSchema,
  claimType: ClaimTypeSchema.optional(),
  confidence: z.number().min(0).max(1).optional(),
  explanation: z.string(),
  evidence: z.array(EvidenceItemSchema),
  sourceStatuses: z.array(EvidenceSourceStatusSchema).optional(),
  retrievedEvidenceCount: z.number().int().nonnegative().optional(),
  excludedEvidenceCount: z.number().int().nonnegative().optional(),
  usedLlm: z.boolean(),
  checkedAt: z.number(),
  cached: z.boolean().optional(),
});
export type ClaimVerdict = z.infer<typeof ClaimVerdictSchema>;

export const AiStyleSignalSchema = z.object({
  label: z.enum(['human-like', 'mixed', 'likely-ai-assisted']),
  score: z.number().min(0).max(1),
  reason: z.string(),
});
export type AiStyleSignal = z.infer<typeof AiStyleSignalSchema>;

export const ArticleExtractSchema = z.object({
  title: z.string(),
  byline: z.string().optional(),
  siteName: z.string().optional(),
  url: z.string(),
  excerpt: z.string().optional(),
  textContent: z.string(),
  wordCount: z.number(),
  aiStyleSignal: AiStyleSignalSchema.optional(),
});
export type ArticleExtract = z.infer<typeof ArticleExtractSchema>;

export interface ExtractedClaim {
  id: string;
  text: string;
  selected: boolean;
}

export interface ImageAnalysis {
  visibleText: string;
  visualSummary: string;
  claims: string[];
}

export const ProviderPresetSchema = z.enum([
  'groq',
  'gemini',
  'openai',
  'openrouter',
  'custom',
]);
export type ProviderPreset = z.infer<typeof ProviderPresetSchema>;

export const ProviderSettingsSchema = z.object({
  preset: ProviderPresetSchema,
  baseUrl: z.string(),
  apiKey: z.string(),
  model: z.string(),
  factCheckApiKey: z.string(),
  language: z.string(),
  showIsland: z.boolean(),
  showSelectionChip: z.boolean(),
  enableAiStyleBadge: z.boolean(),
});
export type ProviderSettings = z.infer<typeof ProviderSettingsSchema>;

export const PROVIDER_PRESETS: Record<
  ProviderPreset,
  { label: string; baseUrl: string; defaultModel: string; placeholderKey: string }
> = {
  groq: {
    label: 'Groq (Open models)',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'openai/gpt-oss-120b',
    placeholderKey: 'gsk_...',
  },
  gemini: {
    label: 'Google Gemini (AI Studio)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-3.5-flash-lite',
    placeholderKey: 'AIza...',
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    placeholderKey: 'sk-...',
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct',
    placeholderKey: 'sk-or-...',
  },
  custom: {
    label: 'Custom OpenAI-compatible',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.1',
    placeholderKey: 'optional-or-key',
  },
};

export const DEFAULT_SETTINGS: ProviderSettings = {
  preset: 'groq',
  baseUrl: PROVIDER_PRESETS.groq.baseUrl,
  apiKey: '',
  model: PROVIDER_PRESETS.groq.defaultModel,
  factCheckApiKey: '',
  language: 'en',
  showIsland: true,
  showSelectionChip: true,
  enableAiStyleBadge: true,
};

export interface HistoryEntry {
  id: string;
  query: string;
  sourceUrl?: string;
  sourceTitle?: string;
  verdict: ClaimVerdict;
  createdAt: number;
}

export type VerifyStage = 'analyzing' | 'retrieving' | 'judging' | 'done' | 'error';

export interface PendingPanelAction {
  tab: 'check' | 'page';
  claimText?: string;
  autoScan?: boolean;
  createdAt: number;
}
