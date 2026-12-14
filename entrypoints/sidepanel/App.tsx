import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  FileText,
  History as HistoryIcon,
  ImagePlus,
  Loader2,
  Link2,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/primitives';
import {
  type BroadcastEvent,
  sendRuntimeMessage,
} from '../../lib/messaging';
import {
  clearHistory,
  consumePendingPanelAction,
  getHistory,
  getSettings,
} from '../../lib/storage';
import {
  extractArticleFromHtml,
  parsePublicArticleUrl,
} from '../../lib/pipeline/article';
import type {
  ArticleExtract,
  ClaimVerdict,
  ExtractedClaim,
  HistoryEntry,
  VerifyStage,
} from '../../lib/types';
import { VerdictCard } from './components/VerdictCard';

type TabId = 'check' | 'page' | 'history';
type CheckMode = 'claim' | 'link' | 'image';
type ArticleOrigin = 'current-page' | 'link' | 'image';

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_ARTICLE_SIZE_BYTES = 5 * 1024 * 1024;

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read the selected image.'));
        return;
      }
      resolve(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function styleSignalLabel(label: 'human-like' | 'mixed' | 'likely-ai-assisted') {
  if (label === 'likely-ai-assisted') return 'more AI-style cues';
  if (label === 'mixed') return 'some AI-style cues';
  return 'few AI-style cues';
}

const EXAMPLE_CLAIMS = [
  'Imran Khan died',
  'The Eiffel Tower grows taller in summer',
  'NASA confirmed water on the Moon',
];

function SkeletonVerdict({ stage }: { stage: VerifyStage | null }) {
  const stageText =
    stage === 'analyzing'
      ? 'Analyzing claim with AI...'
      : stage === 'judging'
        ? 'Synthesizing verdict & sources...'
        : 'Retrieving Wikipedia, Fact Check & GDELT...';

  return (
    <div
      className="tl-card-enter rounded-xl border p-3.5"
      style={{
        backgroundColor: 'var(--tl-surface)',
        borderColor: 'var(--tl-border)',
      }}
    >
      <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--tl-accent)' }}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>{stageText}</span>
      </div>
      <div className="mt-3 space-y-2">
        <div className="tl-skeleton h-4 w-3/4 rounded" />
        <div className="tl-skeleton h-3 w-full rounded" />
        <div className="tl-skeleton h-3 w-5/6 rounded" />
      </div>
      <div className="mt-3 grid gap-2">
        <div className="tl-skeleton h-14 w-full rounded-lg" />
        <div className="tl-skeleton h-14 w-full rounded-lg" />
      </div>
    </div>
  );
}

async function readResponseTextLimited(
  response: Response,
  maxBytes: number,
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The article response had no readable content.');

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(
        `The article page is larger than the ${maxBytes / 1024 / 1024} MB limit.`,
      );
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function fetchArticleHtml(url: URL): Promise<{
  response: Response;
  html: string;
}> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`The article request failed (${response.status}).`);
    }
    const contentType = response.headers.get('content-type')?.toLowerCase();
    if (
      !contentType?.includes('text/html') &&
      !contentType?.includes('application/xhtml+xml')
    ) {
      throw new Error('That link did not return an HTML article.');
    }
    const declaredLength = Number(response.headers.get('content-length'));
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_ARTICLE_SIZE_BYTES
    ) {
      throw new Error('The article page is larger than the 5 MB limit.');
    }
    const html = await readResponseTextLimited(
      response,
      MAX_ARTICLE_SIZE_BYTES,
    );
    return { response, html };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('Reading the article timed out after 20 seconds.');
    }
    if (error instanceof TypeError) {
      throw new Error(
        `Could not read ${url.hostname}. The site may block extension requests; try opening it and using the This page tab.`,
      );
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('check');
  const [hasLlmKey, setHasLlmKey] = useState(false);

  // Check tab state
  const [claimInput, setClaimInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [verifyStage, setVerifyStage] = useState<VerifyStage | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [verdicts, setVerdicts] = useState<ClaimVerdict[]>([]);
  const [checkMode, setCheckMode] = useState<CheckMode>('claim');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [linkInput, setLinkInput] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [selectedImagePreview, setSelectedImagePreview] = useState<
    string | null
  >(null);
  const [sendImageToAi, setSendImageToAi] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // This page tab state
  const [article, setArticle] = useState<ArticleExtract | null>(null);
  const [articleOrigin, setArticleOrigin] =
    useState<ArticleOrigin>('current-page');
  const [analyzedImage, setAnalyzedImage] = useState<File | null>(null);
  const [analyzedImagePreview, setAnalyzedImagePreview] = useState<
    string | null
  >(null);
  const [loadingArticle, setLoadingArticle] = useState(false);
  const [articleError, setArticleError] = useState<string | null>(null);
  const [extractingClaims, setExtractingClaims] = useState(false);
  const [useLlmForPageExtraction, setUseLlmForPageExtraction] = useState(false);
  const [pageClaims, setPageClaims] = useState<ExtractedClaim[]>([]);
  const [pageVerdicts, setPageVerdicts] = useState<Record<string, ClaimVerdict>>({});
  const [pageVerifyErrors, setPageVerifyErrors] = useState<Record<string, string>>({});
  const [verifyingClaimIds, setVerifyingClaimIds] = useState<Record<string, boolean>>({});

  // History tab state
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const activeClaimIdRef = useRef<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!selectedImage) {
      setSelectedImagePreview(null);
      return;
    }
    const previewUrl = URL.createObjectURL(selectedImage);
    setSelectedImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [selectedImage]);

  useEffect(() => {
    if (!analyzedImage) {
      setAnalyzedImagePreview(null);
      return;
    }
    const previewUrl = URL.createObjectURL(analyzedImage);
    setAnalyzedImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [analyzedImage]);

  const clearCheckResults = useCallback(() => {
    activeClaimIdRef.current = null;
    setChecking(false);
    setVerifyStage(null);
    setCheckError(null);
    setVerdicts([]);
  }, []);

  const clearCheck = useCallback(() => {
    clearCheckResults();
    setClaimInput('');
    composerRef.current?.focus();
  }, [clearCheckResults]);

  const refreshHistory = useCallback(async () => {
    const items = await getHistory();
    setHistory(items);
  }, []);

  const refreshSettingsStatus = useCallback(async () => {
    const settings = await getSettings();
    setHasLlmKey(Boolean(settings.apiKey.trim()));
  }, []);

  const runVerifyClaim = useCallback(
    async (text: string, bypassCache = false) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const claimId = crypto.randomUUID();
      activeClaimIdRef.current = claimId;
      setChecking(true);
      setVerifyStage('retrieving');
      setCheckError(null);
      setVerdicts([]);

      try {
        const res = await sendRuntimeMessage({
          type: 'VERIFY_CLAIM',
          claimId,
          claim: trimmed,
          bypassCache,
        });
        if (activeClaimIdRef.current === claimId) {
          if (!res.ok) {
            setCheckError(res.error);
          } else if ('verdict' in res) {
            setVerdicts([res.verdict]);
            void refreshHistory();
          }
        }
      } catch (err) {
        if (activeClaimIdRef.current === claimId) {
          setCheckError(
            err instanceof Error ? err.message : 'Failed to verify claim.',
          );
        }
      } finally {
        if (activeClaimIdRef.current === claimId) {
          setChecking(false);
          setVerifyStage(null);
        }
      }
    },
    [refreshHistory],
  );

  const loadActivePageArticle = useCallback(async (autoScan = false) => {
    setLoadingArticle(true);
    setArticleError(null);
    setArticleOrigin('current-page');
    setAnalyzedImage(null);
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.id) {
        setArticleError('No active browser tab found.');
        setArticle(null);
        return;
      }
      const res = (await chrome.tabs.sendMessage(tab.id, {
        type: 'GET_PAGE_ARTICLE',
      })) as { ok: boolean; article?: ArticleExtract | null; error?: string };

      if (!res?.ok || !res.article) {
        setArticle(null);
        setArticleError(
          'No readable article detected on this tab. Try selecting text on the page or using the Check tab.',
        );
        return;
      }

      setArticle(res.article);
      setArticleOrigin('current-page');
      setPageClaims([]);
      setPageVerdicts({});

      if (autoScan) {
        setExtractingClaims(true);
        const extractRes = await sendRuntimeMessage({
          type: 'EXTRACT_CLAIMS_FROM_TEXT',
          title: res.article.title,
          textContent: res.article.textContent,
          allowLlm: false,
        });
        setExtractingClaims(false);
        if (extractRes.ok && 'claims' in extractRes) {
          setPageClaims(extractRes.claims);
        } else if (!extractRes.ok) {
          setArticleError(extractRes.error);
        }
      }
    } catch {
      setArticle(null);
      setArticleError(
        'Cannot read this page (it may be a browser internal page or still loading). Reload the tab and try again.',
      );
    } finally {
      setLoadingArticle(false);
      setExtractingClaims(false);
    }
  }, []);

  const analyzeArticleLink = useCallback(async () => {
    setLinkBusy(true);
    setSourceError(null);
    setLoadingArticle(true);
    setArticleError(null);

    try {
      const url = parsePublicArticleUrl(linkInput);
      const originPattern = `${url.origin}/*`;
      const permissionRequest = chrome.permissions.request({
        origins: [originPattern],
      });
      if (!(await permissionRequest)) {
        throw new Error(`Permission to read ${url.hostname} was not granted.`);
      }

      const { response, html } = await fetchArticleHtml(url);

      const finalUrl = parsePublicArticleUrl(response.url || url.href);
      const finalOriginPattern = `${finalUrl.origin}/*`;
      if (
        !(await chrome.permissions.contains({
          origins: [finalOriginPattern],
        }))
      ) {
        throw new Error(
          `The article redirected to ${finalUrl.hostname}. Paste the final article URL to grant access.`,
        );
      }

      const extractedArticle = extractArticleFromHtml(html, finalUrl.href);
      if (!extractedArticle) {
        throw new Error(
          'Could not extract a readable article from that page. Try the This page tab after opening the link.',
        );
      }

      setArticle(extractedArticle);
      setArticleOrigin('link');
      setAnalyzedImage(null);
      setPageClaims([]);
      setPageVerdicts({});
      setPageVerifyErrors({});
      setExtractingClaims(true);
      const result = await sendRuntimeMessage({
        type: 'EXTRACT_CLAIMS_FROM_TEXT',
        title: extractedArticle.title,
        textContent: extractedArticle.textContent,
        allowLlm: false,
      });
      if (!result.ok) {
        setArticleError(result.error);
      } else if (!('claims' in result)) {
        setArticleError('The article claims could not be extracted.');
      } else {
        setPageClaims(result.claims);
        if (result.claims.length === 0) {
          setArticleError(
            'No checkable claims were extracted. Try enabling AI extraction after reviewing the article.',
          );
        }
      }
      setActiveTab('page');
    } catch (error) {
      setSourceError(
        error instanceof Error ? error.message : 'Could not analyze this link.',
      );
    } finally {
      setLinkBusy(false);
      setLoadingArticle(false);
      setExtractingClaims(false);
    }
  }, [linkInput]);

  const analyzeSelectedImage = useCallback(async () => {
    if (!selectedImage) return;
    if (!hasLlmKey) {
      setSourceError('Connect an AI provider before analyzing images.');
      return;
    }
    if (!sendImageToAi) {
      setSourceError('Confirm image sharing before starting image analysis.');
      return;
    }

    setImageBusy(true);
    setSourceError(null);
    setArticleError(null);
    try {
      const imageDataUrl = await readImageAsDataUrl(selectedImage);
      const result = await sendRuntimeMessage({
        type: 'ANALYZE_IMAGE',
        imageDataUrl,
      });
      if (!result.ok) throw new Error(result.error);
      if (!('imageAnalysis' in result)) {
        throw new Error('The image analysis response was incomplete.');
      }

      const { visibleText, visualSummary, claims } = result.imageAnalysis;
      const excerpt = [
        visibleText ? `Text read from image:\n${visibleText}` : '',
        visualSummary ? `Visual summary:\n${visualSummary}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      const textContent = [
        excerpt,
        claims.length > 0
          ? `Checkable claims:\n${claims.map((claim) => `- ${claim}`).join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      const wordCount = textContent.split(/\s+/).filter(Boolean).length;

      setArticle({
        title: 'Image analysis',
        siteName: 'Uploaded image',
        url: '',
        excerpt: excerpt || 'No readable text or visual summary was returned.',
        textContent,
        wordCount,
      });
      setArticleOrigin('image');
      setAnalyzedImage(selectedImage);
      setPageClaims(
        claims.map((text, index) => ({
          id: `image-claim-${crypto.randomUUID()}-${index}`,
          text,
          selected: index < 5,
        })),
      );
      setPageVerdicts({});
      setPageVerifyErrors({});
      setActiveTab('page');
      if (claims.length === 0) {
        setArticleError(
          'No checkable claims were identified. The extracted text and visual summary are shown above.',
        );
      }
    } catch (error) {
      setSourceError(
        error instanceof Error ? error.message : 'Could not analyze this image.',
      );
    } finally {
      setImageBusy(false);
    }
  }, [hasLlmKey, selectedImage, sendImageToAi]);

  const handleScanPageClaims = useCallback(async () => {
    if (!article) return;
    setExtractingClaims(true);
    setArticleError(null);
    try {
      const res = await sendRuntimeMessage({
        type: 'EXTRACT_CLAIMS_FROM_TEXT',
        title: article.title,
        textContent: article.textContent,
        allowLlm: useLlmForPageExtraction,
      });
      if (!res.ok) {
        setArticleError(res.error);
      } else if ('claims' in res) {
        setPageClaims(res.claims);
      }
    } catch (err) {
      setArticleError(
        err instanceof Error ? err.message : 'Failed to extract claims.',
      );
    } finally {
      setExtractingClaims(false);
    }
  }, [article, useLlmForPageExtraction]);

  const verifySinglePageClaim = useCallback(
    async (claim: ExtractedClaim, bypassCache = false) => {
      setVerifyingClaimIds((prev) => ({ ...prev, [claim.id]: true }));
      setPageVerifyErrors((prev) => {
        const next = { ...prev };
        delete next[claim.id];
        return next;
      });
      try {
        const res = await sendRuntimeMessage({
          type: 'VERIFY_CLAIM',
          claimId: claim.id,
          claim: claim.text,
          sourceUrl: article?.url || undefined,
          sourceTitle: article?.title || undefined,
          bypassCache,
        });
        if (!res.ok) {
          throw new Error(res.error);
        }
        if ('verdict' in res) {
          setPageVerdicts((prev) => ({ ...prev, [claim.id]: res.verdict }));
          void refreshHistory();
        }
      } catch (err) {
        setPageVerifyErrors((prev) => ({
          ...prev,
          [claim.id]:
            err instanceof Error ? err.message : 'Failed to verify this claim.',
        }));
      } finally {
        setVerifyingClaimIds((prev) => ({ ...prev, [claim.id]: false }));
      }
    },
    [article, refreshHistory],
  );

  const handleVerifyTopClaims = useCallback(async () => {
    const selected = pageClaims.filter((c) => c.selected);
    const targets = (selected.length > 0 ? selected : pageClaims).slice(0, 5);
    for (const claim of targets) {
      await verifySinglePageClaim(claim);
    }
  }, [pageClaims, verifySinglePageClaim]);

  // Initial load & pending actions
  useEffect(() => {
    void refreshSettingsStatus();
    void refreshHistory();

    void consumePendingPanelAction().then((action) => {
      if (!action) return;
      setActiveTab(action.tab);
      if (action.tab === 'check' && action.claimText) {
        setClaimInput(action.claimText);
        void runVerifyClaim(action.claimText);
      } else if (action.tab === 'page') {
        void loadActivePageArticle(Boolean(action.autoScan));
      }
    });

    const listener = (message: BroadcastEvent) => {
      if (
        message.type === 'VERIFY_PROGRESS' &&
        message.claimId === activeClaimIdRef.current
      ) {
        setVerifyStage(message.stage);
      } else if (message.type === 'PANEL_ACTION') {
        setActiveTab(message.tab);
        if (message.tab === 'check' && message.claimText) {
          setClaimInput(message.claimText);
          void runVerifyClaim(message.claimText);
        } else if (message.tab === 'page') {
          void loadActivePageArticle(Boolean(message.autoScan));
        }
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    const storageListener = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area === 'local' && changes.truthlens_settings) {
        void refreshSettingsStatus();
      }
    };
    chrome.storage.onChanged.addListener(storageListener);

    return () => {
      chrome.runtime.onMessage.removeListener(listener);
      chrome.storage.onChanged.removeListener(storageListener);
    };
  }, [loadActivePageArticle, refreshHistory, refreshSettingsStatus, runVerifyClaim]);

  // Load article automatically when switching to "This page" if not loaded yet
  useEffect(() => {
    if (activeTab === 'page' && !article && !loadingArticle && !articleError) {
      void loadActivePageArticle(false);
    }
  }, [activeTab, article, articleError, loadingArticle, loadActivePageArticle]);

  const tabIndex = activeTab === 'check' ? 0 : activeTab === 'page' ? 1 : 2;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header
        className="sticky top-0 z-10 border-b px-4 pt-3 pb-0 backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in oklch, var(--tl-bg) 88%, transparent)',
          borderColor: 'var(--tl-border)',
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img
              src="/truthlens-wordmark.svg"
              alt=""
              className="h-7 w-[42px] shrink-0 object-contain"
            />
            <div>
              <h1 className="text-sm font-semibold leading-none tracking-tight">
                TruthLens
              </h1>
              <p
                className="mt-0.5 text-[11px]"
                style={{ color: 'var(--tl-text-muted)' }}
              >
                {hasLlmKey ? 'AI + Evidence' : 'Evidence only'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => chrome.runtime.openOptionsPage()}
            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--tl-surface-muted)] cursor-pointer"
            style={{
              backgroundColor: 'var(--tl-surface)',
              borderColor: 'var(--tl-border)',
              color: hasLlmKey ? 'var(--tl-supported)' : 'var(--tl-text)',
            }}
            title="Provider & API key settings"
            aria-label="Open settings"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{hasLlmKey ? 'AI Ready' : 'Connect AI'}</span>
          </button>
        </div>

        {/* Tab bar with animated underline */}
        <nav className="relative mt-3 grid grid-cols-3 text-xs font-medium" role="tablist">
          {(
            [
              { id: 'check', label: 'Check', Icon: Search },
              { id: 'page', label: 'This page', Icon: FileText },
              { id: 'history', label: 'History', Icon: HistoryIcon },
            ] as const
          ).map(({ id, label, Icon }) => {
            const isSelected = activeTab === id;
            return (
              <button
                key={id}
                role="tab"
                aria-selected={isSelected}
                type="button"
                onClick={() => setActiveTab(id)}
                className="flex items-center justify-center gap-1.5 py-2 transition-colors cursor-pointer"
                style={{
                  color: isSelected ? 'var(--tl-text)' : 'var(--tl-text-muted)',
                }}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 h-0.5 w-1/3 rounded-full transition-transform duration-200 ease-out"
            style={{
              backgroundColor: 'var(--tl-primary)',
              transform: `translateX(${tabIndex * 100}%)`,
            }}
          />
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-3.5">
        {activeTab === 'check' && (
          <div className="tl-tab-panel space-y-3.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (checkMode === 'claim') {
                  void runVerifyClaim(claimInput);
                } else if (checkMode === 'link') {
                  void analyzeArticleLink();
                } else {
                  void analyzeSelectedImage();
                }
              }}
              className="rounded-xl border p-3 shadow-xs"
              style={{
                backgroundColor: 'var(--tl-surface)',
                borderColor: 'var(--tl-border)',
              }}
            >
              <div className="mb-3 grid grid-cols-3 gap-1" role="tablist" aria-label="Check input type">
                {([
                  { id: 'claim', label: 'Claim', Icon: Search },
                  { id: 'link', label: 'Article link', Icon: Link2 },
                  { id: 'image', label: 'Image', Icon: ImagePlus },
                ] as const).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={checkMode === id}
                    disabled={linkBusy || imageBusy}
                    onClick={() => {
                      setCheckMode(id);
                      setSourceError(null);
                      setCheckError(null);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium"
                    style={{
                      backgroundColor:
                        checkMode === id
                          ? 'var(--tl-surface-muted)'
                          : 'transparent',
                      color:
                        checkMode === id
                          ? 'var(--tl-text)'
                          : 'var(--tl-text-muted)',
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {checkMode === 'claim' && (
                <>
                  <label htmlFor="claim-composer" className="sr-only">
                    Paste a claim or rumor
                  </label>
                  <textarea
                    id="claim-composer"
                    ref={composerRef}
                    rows={3}
                    value={claimInput}
                    onChange={(e) => {
                      setClaimInput(e.target.value);
                      clearCheckResults();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (!checking) void runVerifyClaim(claimInput);
                      }
                    }}
                    placeholder="Paste a claim or rumor to verify against public evidence..."
                    className="w-full resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:text-[var(--tl-text-muted)]"
                  />
                  <div className="mt-2 flex items-center justify-end gap-2">
                    {(claimInput.trim() ||
                      verdicts.length > 0 ||
                      checkError ||
                      checking) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={clearCheck}
                        aria-label="Clear claim and results"
                        title="Clear claim and results"
                      >
                        <X className="h-3.5 w-3.5" />
                        Clear
                      </Button>
                    )}
                    <button
                      type="submit"
                      disabled={checking || !claimInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-opacity disabled:opacity-45 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--tl-primary)',
                        color: 'var(--tl-primary-fg)',
                      }}
                    >
                      {checking ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Checking...
                        </>
                      ) : (
                        <>
                          <Search className="h-3.5 w-3.5" />
                          Verify claim
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}

              {checkMode === 'link' && (
                <>
                  <label
                    htmlFor="article-link"
                    className="text-xs font-medium"
                  >
                    Paste a public article URL
                  </label>
                  <input
                    id="article-link"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    disabled={linkBusy}
                    placeholder="https://example.com/article"
                    className="mt-1.5 w-full rounded-md border bg-transparent px-2.5 py-2 text-sm outline-none focus:border-[var(--tl-accent)]"
                    style={{ borderColor: 'var(--tl-border)' }}
                  />
                  <p
                    className="mt-2 text-[10px] leading-relaxed"
                    style={{ color: 'var(--tl-text-muted)' }}
                  >
                    TruthLens will ask permission to read that site, extract
                    claims locally, then let you verify them against sources.
                    The article is not sent to an AI provider by default.
                  </p>
                  <div className="mt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={linkBusy || !linkInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-45"
                      style={{
                        backgroundColor: 'var(--tl-primary)',
                        color: 'var(--tl-primary-fg)',
                      }}
                    >
                      {linkBusy ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Reading article...
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5" />
                          Analyze link
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}

              {checkMode === 'image' && (
                <>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0] ?? null;
                      e.currentTarget.value = '';
                      if (!file) return;
                      if (
                        !['image/png', 'image/jpeg', 'image/webp'].includes(
                          file.type,
                        )
                      ) {
                        setSourceError('Choose a PNG, JPEG, or WebP image.');
                        return;
                      }
                      if (file.size === 0) {
                        setSourceError('The selected image is empty.');
                        return;
                      }
                      if (file.size > MAX_IMAGE_SIZE_BYTES) {
                        setSourceError('Images must be 5 MB or smaller.');
                        return;
                      }
                      setSelectedImage(file);
                      setSendImageToAi(false);
                      setSourceError(null);
                    }}
                  />
                  {selectedImagePreview && selectedImage && (
                    <div className="flex items-center gap-3">
                      <img
                        src={selectedImagePreview}
                        alt="Selected image preview"
                        className="h-16 w-16 rounded-md border object-contain"
                        style={{ borderColor: 'var(--tl-border)' }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">
                          {selectedImage.name}
                        </p>
                        <p
                          className="text-[10px]"
                          style={{ color: 'var(--tl-text-muted)' }}
                        >
                          {(selectedImage.size / 1024 / 1024).toFixed(2)} MB
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedImage(null);
                          setSendImageToAi(false);
                        }}
                        aria-label="Remove selected image"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    disabled={imageBusy}
                    onClick={() => imageInputRef.current?.click()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    Choose image
                  </Button>
                  <label className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed">
                    <input
                      type="checkbox"
                      checked={sendImageToAi}
                      disabled={!hasLlmKey || imageBusy}
                      onChange={(e) => setSendImageToAi(e.target.checked)}
                      className="mt-0.5 accent-[var(--tl-accent)]"
                    />
                    <span style={{ color: 'var(--tl-text-muted)' }}>
                      I agree to send this image to my configured AI provider
                      for text recognition and visual analysis. Use a
                      vision-capable model. This does not detect image
                      manipulation or prove authenticity.
                    </span>
                  </label>
                  <p
                    className="mt-1 text-[10px] leading-relaxed"
                    style={{ color: 'var(--tl-text-muted)' }}
                  >
                    The original image is not saved by TruthLens. Verified
                    claim text and verdicts are saved to local history.
                  </p>
                  {!hasLlmKey && (
                    <p
                      className="mt-2 text-[10px]"
                      style={{ color: 'var(--tl-text-muted)' }}
                    >
                      Connect an AI provider in Settings to analyze images.
                    </p>
                  )}
                  <div className="mt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={
                        imageBusy ||
                        !selectedImage ||
                        !sendImageToAi ||
                        !hasLlmKey
                      }
                      className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-45"
                      style={{
                        backgroundColor: 'var(--tl-primary)',
                        color: 'var(--tl-primary-fg)',
                      }}
                    >
                      {imageBusy ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Analyzing image...
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-3.5 w-3.5" />
                          Analyze image
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </form>

            {sourceError && (
              <p
                role="alert"
                className="rounded-lg border p-2.5 text-xs"
                style={{
                  borderColor: 'var(--tl-refuted)',
                  color: 'var(--tl-refuted)',
                }}
              >
                {sourceError}
              </p>
            )}

            {checkMode === 'claim' &&
              verdicts.length === 0 &&
              !checking &&
              !checkError && (
                <div className="space-y-2">
                  <p
                    className="text-[11px] font-medium"
                    style={{ color: 'var(--tl-text-muted)' }}
                  >
                    Try an example:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {EXAMPLE_CLAIMS.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => {
                          setClaimInput(example);
                          void runVerifyClaim(example);
                        }}
                        className="rounded-full border px-2.5 py-1 text-[11px] transition-colors hover:border-[var(--tl-accent)] cursor-pointer"
                        style={{
                          backgroundColor: 'var(--tl-surface)',
                          borderColor: 'var(--tl-border)',
                        }}
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {checkMode === 'claim' && checking && (
              <SkeletonVerdict stage={verifyStage} />
            )}

            {checkMode === 'claim' && checkError && (
              <div
                className="rounded-xl border p-3 text-xs"
                style={{
                  backgroundColor: 'var(--tl-refuted-bg)',
                  borderColor: 'var(--tl-refuted)',
                  color: 'var(--tl-refuted)',
                }}
              >
                <p className="font-medium">Verification failed</p>
                <p className="mt-1 opacity-90">{checkError}</p>
                <button
                  type="button"
                  onClick={() => void runVerifyClaim(claimInput, true)}
                  className="mt-2 inline-flex items-center gap-1 rounded px-2 py-1 font-semibold underline cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              </div>
            )}

            {checkMode === 'claim' && (
              <section
                aria-label="Verification result"
                aria-live="polite"
                aria-busy={checking}
                className="space-y-3"
              >
                {verdicts.length > 0 && (
                  <h2
                    className="text-[11px] font-medium uppercase tracking-wider"
                    style={{ color: 'var(--tl-text-muted)' }}
                  >
                    Result for this claim
                  </h2>
                )}
                {verdicts.map((v) => (
                  <VerdictCard
                    key={v.id}
                    verdict={v}
                    onRetry={() => void runVerifyClaim(v.claim, true)}
                  />
                ))}
              </section>
            )}
          </div>
        )}

        {activeTab === 'page' && (
          <div className="tl-tab-panel space-y-3.5">
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-medium"
                style={{ color: 'var(--tl-text-muted)' }}
              >
                {articleOrigin === 'link'
                  ? 'Linked article analysis'
                  : articleOrigin === 'image'
                    ? 'Image analysis'
                    : 'Active tab extraction'}
              </span>
              {articleOrigin === 'current-page' && (
                <button
                  type="button"
                  onClick={() => void loadActivePageArticle(false)}
                  disabled={loadingArticle}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors hover:bg-[var(--tl-surface-muted)] cursor-pointer"
                  style={{ color: 'var(--tl-accent)' }}
                >
                  <RefreshCw
                    className={`h-3 w-3 ${loadingArticle ? 'animate-spin' : ''}`}
                  />
                  Refresh page
                </button>
              )}
            </div>

            {loadingArticle && <SkeletonVerdict stage="retrieving" />}

            {articleError && !loadingArticle && (
              <div
                className="rounded-xl border border-dashed p-3.5 text-xs leading-relaxed"
                style={{
                  borderColor: 'var(--tl-border)',
                  color: 'var(--tl-text-muted)',
                }}
              >
                {articleError}
              </div>
            )}

            {article && !loadingArticle && (
              <div
                className="rounded-xl border p-3.5 space-y-2.5"
                style={{
                  backgroundColor: 'var(--tl-surface)',
                  borderColor: 'var(--tl-border)',
                }}
              >
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {article.siteName && (
                    <span
                      className="rounded px-1.5 py-0.5 font-semibold"
                      style={{
                        backgroundColor: 'var(--tl-accent-soft)',
                        color: 'var(--tl-accent)',
                      }}
                    >
                      {article.siteName}
                    </span>
                  )}
                  {articleOrigin !== 'image' && (
                    <span style={{ color: 'var(--tl-text-muted)' }}>
                      {article.wordCount} words
                    </span>
                  )}
                  {article.aiStyleSignal && (
                    <span
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium"
                      style={{
                        backgroundColor: 'var(--tl-surface-muted)',
                        color: 'var(--tl-text-muted)',
                      }}
                      title={`${article.aiStyleSignal.reason} This weak heuristic cannot reliably identify AI authorship.`}
                    >
                      <Sparkles className="h-3 w-3" />
                      Style cues: {styleSignalLabel(article.aiStyleSignal.label)}
                    </span>
                  )}
                </div>

                <h2 className="text-sm font-semibold leading-snug">
                  {article.title}
                </h2>
                {articleOrigin === 'image' && analyzedImagePreview && (
                  <img
                    src={analyzedImagePreview}
                    alt="Analyzed upload"
                    className="max-h-48 w-full rounded-md border object-contain"
                    style={{ borderColor: 'var(--tl-border)' }}
                  />
                )}
                {article.byline && (
                  <p
                    className="text-[11px]"
                    style={{ color: 'var(--tl-text-muted)' }}
                  >
                    By {article.byline}
                  </p>
                )}
                {article.excerpt && (
                  <p
                    className="line-clamp-5 whitespace-pre-wrap text-[11px] leading-relaxed"
                    style={{ color: 'var(--tl-text-muted)' }}
                  >
                    {article.excerpt}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  {articleOrigin !== 'image' && (
                    <>
                      <label className="flex basis-full items-start gap-2 text-[11px] leading-relaxed">
                        <input
                          type="checkbox"
                          checked={useLlmForPageExtraction}
                          disabled={!hasLlmKey}
                          onChange={(e) =>
                            setUseLlmForPageExtraction(e.target.checked)
                          }
                          className="mt-0.5 accent-[var(--tl-accent)]"
                        />
                        <span style={{ color: 'var(--tl-text-muted)' }}>
                          Use AI to extract claims (sends up to 9,000
                          characters of this article to your configured
                          provider).
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleScanPageClaims()}
                        disabled={extractingClaims}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity disabled:opacity-50 cursor-pointer"
                        style={{ backgroundColor: 'var(--tl-accent)' }}
                      >
                        {extractingClaims ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Extracting claims...
                          </>
                        ) : (
                          <>
                            <CheckSquare className="h-3.5 w-3.5" />
                            {articleOrigin === 'link'
                              ? 'Extract claims'
                              : 'Scan page'}
                          </>
                        )}
                      </button>
                    </>
                  )}

                  {pageClaims.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleVerifyTopClaims()}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--tl-accent)] cursor-pointer"
                      style={{
                        borderColor: 'var(--tl-border)',
                        color: 'var(--tl-text)',
                      }}
                    >
                      Verify top 5
                    </button>
                  )}
                </div>
              </div>
            )}

            {article &&
              pageClaims.length === 0 &&
              !extractingClaims &&
              !articleError && (
                <p
                  className="rounded-lg border border-dashed p-3 text-xs"
                  style={{
                    borderColor: 'var(--tl-border)',
                    color: 'var(--tl-text-muted)',
                  }}
                >
                  No checkable claims have been extracted yet.
                </p>
              )}

            {pageClaims.length > 0 && (
              <div className="space-y-2.5">
                {pageClaims.map((claim) => {
                  const verdict = pageVerdicts[claim.id];
                  const isBusy = verifyingClaimIds[claim.id];
                  return (
                    <div key={claim.id} className="space-y-2">
                      <div
                        className="flex items-start gap-2.5 rounded-xl border p-3"
                        style={{
                          backgroundColor: 'var(--tl-surface)',
                          borderColor: 'var(--tl-border)',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={claim.selected}
                          onChange={(e) =>
                            setPageClaims((prev) =>
                              prev.map((c) =>
                                c.id === claim.id
                                  ? { ...c, selected: e.target.checked }
                                  : c,
                              ),
                            )
                          }
                          className="mt-0.5 accent-[var(--tl-accent)]"
                          aria-label={`Select claim: ${claim.text}`}
                        />
                        <p className="flex-1 text-xs leading-relaxed">
                          {claim.text}
                        </p>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void verifySinglePageClaim(claim)}
                          className="shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                          style={{
                            backgroundColor: 'var(--tl-accent-soft)',
                            color: 'var(--tl-accent)',
                          }}
                        >
                          {isBusy ? 'Checking...' : verdict ? 'Re-check' : 'Verify'}
                        </button>
                      </div>
                      {pageVerifyErrors[claim.id] && (
                        <p
                          className="rounded-lg border px-3 py-2 text-[11px]"
                          role="alert"
                          style={{
                            borderColor: 'var(--tl-refuted)',
                            color: 'var(--tl-refuted)',
                          }}
                        >
                          {pageVerifyErrors[claim.id]}
                        </p>
                      )}
                      {isBusy && !verdict && (
                        <SkeletonVerdict stage="retrieving" />
                      )}
                      {verdict && (
                        <VerdictCard
                          verdict={verdict}
                          onRetry={() => void verifySinglePageClaim(claim, true)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div className="tl-tab-panel space-y-3">
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-medium"
                style={{ color: 'var(--tl-text-muted)' }}
              >
                Recent local checks ({history.length})
              </span>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    void clearHistory().then(() => setHistory([]));
                  }}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors hover:bg-[var(--tl-surface-muted)] cursor-pointer"
                  style={{ color: 'var(--tl-text-muted)' }}
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p
                className="rounded-xl border border-dashed p-4 text-center text-xs"
                style={{
                  borderColor: 'var(--tl-border)',
                  color: 'var(--tl-text-muted)',
                }}
              >
                No checks yet. Verify a claim or scan a page to build local
                history.
              </p>
            ) : (
              <div className="space-y-2">
                {history.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setVerdicts((prev) => [
                        entry.verdict,
                        ...prev.filter((v) => v.id !== entry.verdict.id),
                      ]);
                      setClaimInput(entry.query);
                      setActiveTab('check');
                    }}
                    className="w-full rounded-xl border p-3 text-left transition-colors hover:border-[var(--tl-accent)] cursor-pointer"
                    style={{
                      backgroundColor: 'var(--tl-surface)',
                      borderColor: 'var(--tl-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className="rounded-full px-2 py-0.5 font-semibold capitalize"
                        style={{
                          backgroundColor: `var(--tl-${entry.verdict.verdict}-bg)`,
                          color: `var(--tl-${entry.verdict.verdict})`,
                        }}
                      >
                        {entry.verdict.verdict}
                      </span>
                      <span style={{ color: 'var(--tl-text-muted)' }}>
                        {new Date(entry.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-medium line-clamp-2">
                      {entry.query}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Honest Footer */}
      <footer
        className="border-t px-4 py-2.5 text-center text-[11px]"
        style={{
          borderColor: 'var(--tl-border)',
          color: 'var(--tl-text-muted)',
        }}
      >
        Evidence-based assistant, not a newsroom. Always open the sources.
      </footer>
    </div>
  );
}
