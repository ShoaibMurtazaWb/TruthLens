import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  FileText,
  History as HistoryIcon,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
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
import type {
  ArticleExtract,
  ClaimVerdict,
  ExtractedClaim,
  HistoryEntry,
  VerifyStage,
} from '../../lib/types';
import { VerdictCard } from './components/VerdictCard';

type TabId = 'check' | 'page' | 'history';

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

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('check');
  const [hasLlmKey, setHasLlmKey] = useState(false);

  // Check tab state
  const [claimInput, setClaimInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [verifyStage, setVerifyStage] = useState<VerifyStage | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [verdicts, setVerdicts] = useState<ClaimVerdict[]>([]);

  // This page tab state
  const [article, setArticle] = useState<ArticleExtract | null>(null);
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

      try {
        const res = await sendRuntimeMessage({
          type: 'VERIFY_CLAIM',
          claimId,
          claim: trimmed,
          bypassCache,
        });
        if (!res.ok) {
          setCheckError(res.error);
        } else if ('verdict' in res) {
          setVerdicts((prev) => [
            res.verdict,
            ...prev.filter((v) => v.claim.toLowerCase() !== res.verdict.claim.toLowerCase()),
          ]);
          void refreshHistory();
        }
      } catch (err) {
        setCheckError(
          err instanceof Error ? err.message : 'Failed to verify claim.',
        );
      } finally {
        setChecking(false);
        setVerifyStage(null);
      }
    },
    [refreshHistory],
  );

  const loadActivePageArticle = useCallback(async (autoScan = false) => {
    setLoadingArticle(true);
    setArticleError(null);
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
          sourceUrl: article?.url,
          sourceTitle: article?.title,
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
            <div
              className="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold"
              style={{
                backgroundColor: 'var(--tl-primary)',
                color: 'var(--tl-primary-fg)',
              }}
            >
              TL
            </div>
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
                void runVerifyClaim(claimInput);
              }}
              className="rounded-xl border p-3 shadow-xs"
              style={{
                backgroundColor: 'var(--tl-surface)',
                borderColor: 'var(--tl-border)',
              }}
            >
              <label htmlFor="claim-composer" className="sr-only">
                Paste a claim or rumor
              </label>
              <textarea
                id="claim-composer"
                ref={composerRef}
                rows={3}
                value={claimInput}
                onChange={(e) => setClaimInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void runVerifyClaim(claimInput);
                  }
                }}
                placeholder="Paste a claim or rumor to verify against public evidence..."
                className="w-full resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:text-[var(--tl-text-muted)]"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--tl-text-muted)' }}
                >
                  Press Enter to check
                </span>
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
            </form>

            {verdicts.length === 0 && !checking && !checkError && (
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

            {checking && <SkeletonVerdict stage={verifyStage} />}

            {checkError && (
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

            <div className="space-y-3">
              {verdicts.map((v) => (
                <VerdictCard
                  key={v.id}
                  verdict={v}
                  onRetry={() => void runVerifyClaim(v.claim, true)}
                />
              ))}
            </div>
          </div>
        )}

        {activeTab === 'page' && (
          <div className="tl-tab-panel space-y-3.5">
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-medium"
                style={{ color: 'var(--tl-text-muted)' }}
              >
                Active tab extraction
              </span>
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
                  <span style={{ color: 'var(--tl-text-muted)' }}>
                    {article.wordCount} words
                  </span>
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
                {article.byline && (
                  <p
                    className="text-[11px]"
                    style={{ color: 'var(--tl-text-muted)' }}
                  >
                    By {article.byline}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <label className="flex basis-full items-start gap-2 text-[11px] leading-relaxed">
                    <input
                      type="checkbox"
                      checked={useLlmForPageExtraction}
                      disabled={!hasLlmKey}
                      onChange={(e) => setUseLlmForPageExtraction(e.target.checked)}
                      className="mt-0.5 accent-[var(--tl-accent)]"
                    />
                    <span style={{ color: 'var(--tl-text-muted)' }}>
                      Use AI to extract claims (sends up to 9,000 characters of
                      this article to your configured provider).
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
                        Scan page
                      </>
                    )}
                  </button>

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
