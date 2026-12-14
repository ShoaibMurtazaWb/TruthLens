import type {
  ArticleExtract,
  ClaimVerdict,
  ExtractedClaim,
  ImageAnalysis,
  ProviderSettings,
  VerifyStage,
} from './types';

export type RuntimeRequest =
  | {
      type: 'VERIFY_CLAIM';
      claimId: string;
      claim: string;
      sourceUrl?: string;
      sourceTitle?: string;
      bypassCache?: boolean;
    }
  | {
      type: 'EXTRACT_CLAIMS_FROM_TEXT';
      title: string;
      textContent: string;
      allowLlm?: boolean;
    }
  | {
      type: 'ANALYZE_IMAGE';
      imageDataUrl: string;
    }
  | {
      type: 'OPEN_SIDE_PANEL_WITH_ACTION';
      tab: 'check' | 'page';
      claimText?: string;
      autoScan?: boolean;
    }
  | {
      type: 'TEST_PROVIDER';
      settings: ProviderSettings;
    }
  | {
      type: 'GET_PAGE_ARTICLE';
    };

export type RuntimeResponse =
  | { ok: true; verdict: ClaimVerdict }
  | { ok: true; claims: ExtractedClaim[]; usedLlm: boolean }
  | { ok: true; imageAnalysis: ImageAnalysis }
  | { ok: true; article: ArticleExtract | null }
  | { ok: true; message: string }
  | { ok: false; error: string };

export type BroadcastEvent =
  | {
      type: 'VERIFY_PROGRESS';
      claimId: string;
      stage: VerifyStage;
      message?: string;
    }
  | {
      type: 'PANEL_ACTION';
      tab: 'check' | 'page';
      claimText?: string;
      autoScan?: boolean;
    };

export function sendRuntimeMessage<T extends RuntimeResponse>(
  msg: RuntimeRequest,
): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}
