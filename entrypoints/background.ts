import type { BroadcastEvent, RuntimeRequest } from '../lib/messaging';
import { aggregateVerdict } from '../lib/pipeline/aggregate';
import {
  getVerdictCacheTtlMs,
  makeVerdictCacheKey,
} from '../lib/pipeline/cache';
import { analyzeImage } from '../lib/pipeline/analyzeImage';
import { extractAtomicClaims } from '../lib/pipeline/extractClaims';
import { judgeEvidence } from '../lib/pipeline/judge';
import { precheckClaimWithAi } from '../lib/pipeline/precheck';
import { retrieveEvidence } from '../lib/pipeline/retrieve';
import { testProviderConnection } from '../lib/providers/openai-compatible';
import {
  addHistoryEntry,
  getSettings,
  setPendingPanelAction,
} from '../lib/storage';
import type { ClaimVerdict } from '../lib/types';

const MAX_MEMORY_CACHE_ITEMS = 100;
const memoryCache = new Map<string, { verdict: ClaimVerdict; expiresAt: number }>();

function remember(
  key: string,
  entry: { verdict: ClaimVerdict; expiresAt: number },
) {
  memoryCache.delete(key);
  memoryCache.set(key, entry);
  while (memoryCache.size > MAX_MEMORY_CACHE_ITEMS) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryCache.delete(oldestKey);
  }
}

async function getCachedVerdict(
  claim: string,
  settings: Awaited<ReturnType<typeof getSettings>>,
): Promise<ClaimVerdict | null> {
  const key = await makeVerdictCacheKey(claim, settings);
  const now = Date.now();

  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > now) {
    remember(key, mem);
    return { ...mem.verdict, cached: true };
  }
  if (mem) memoryCache.delete(key);

  try {
    const stored = await chrome.storage.session.get(key);
    const entry = stored[key] as
      | { verdict: ClaimVerdict; expiresAt: number }
      | undefined;
    if (entry && entry.expiresAt > now) {
      remember(key, entry);
      return { ...entry.verdict, cached: true };
    }
    if (entry) await chrome.storage.session.remove(key);
  } catch {
    // The in-memory cache remains usable if session storage is unavailable.
  }

  return null;
}

async function setCachedVerdict(
  claim: string,
  verdict: ClaimVerdict,
  settings: Awaited<ReturnType<typeof getSettings>>,
): Promise<void> {
  const key = await makeVerdictCacheKey(claim, settings);
  const entry = {
    verdict,
    expiresAt: Date.now() + getVerdictCacheTtlMs(claim),
  };
  remember(key, entry);
  try {
    await chrome.storage.session.set({ [key]: entry });
  } catch {
    // The in-memory cache remains usable if session storage is unavailable.
  }
}

function broadcast(event: BroadcastEvent) {
  chrome.runtime.sendMessage(event).catch(() => {
    // Side panel may not be open yet
  });
}

export default defineBackground(() => {
  void chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => {});

  chrome.runtime.onMessage.addListener(
    (message: RuntimeRequest, sender, sendResponse) => {
      if (!message || typeof message !== 'object' || !('type' in message)) {
        return false;
      }

      if (message.type === 'VERIFY_CLAIM') {
        void (async () => {
          try {
            const settings = await getSettings();
            if (!message.bypassCache) {
              const cached = await getCachedVerdict(message.claim, settings);
              if (cached) {
                sendResponse({
                  ok: true,
                  verdict: { ...cached, id: message.claimId },
                });
                return;
              }
            }

            broadcast({
              type: 'VERIFY_PROGRESS',
              claimId: message.claimId,
              stage: 'analyzing',
            });

            const precheck = await precheckClaimWithAi(message.claim, settings);

            broadcast({
              type: 'VERIFY_PROGRESS',
              claimId: message.claimId,
              stage: 'retrieving',
            });

            const retrieval = await retrieveEvidence(
              message.claim,
              settings,
              precheck?.searchQueries,
            );

            broadcast({
              type: 'VERIFY_PROGRESS',
              claimId: message.claimId,
              stage: 'judging',
            });

            const judged = await judgeEvidence(
              message.claim,
              retrieval.evidence,
              settings,
              precheck,
            );
            const verdict = aggregateVerdict(
              message.claimId,
              message.claim,
              judged.evidence,
              judged.explanation,
              judged.usedLlm,
              judged.claimType,
              retrieval.sourceStatuses,
              judged.retrievedEvidenceCount,
              judged.excludedEvidenceCount,
            );

            await setCachedVerdict(message.claim, verdict, settings);
            await addHistoryEntry({
              id: verdict.id,
              query: message.claim,
              sourceUrl: message.sourceUrl,
              sourceTitle: message.sourceTitle,
              verdict,
              createdAt: verdict.checkedAt,
            });

            broadcast({
              type: 'VERIFY_PROGRESS',
              claimId: message.claimId,
              stage: 'done',
            });

            sendResponse({ ok: true, verdict });
          } catch (err) {
            sendResponse({
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Unexpected verification error.',
            });
          }
        })();
        return true;
      }

      if (message.type === 'EXTRACT_CLAIMS_FROM_TEXT') {
        void (async () => {
          try {
            const settings = await getSettings();
            const result = await extractAtomicClaims(
              message.title,
              message.textContent,
              settings,
              message.allowLlm,
            );
            sendResponse({
              ok: true,
              claims: result.claims,
              usedLlm: result.usedLlm,
            });
          } catch (err) {
            sendResponse({
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Failed to extract claims.',
            });
          }
        })();
        return true;
      }

      if (message.type === 'ANALYZE_IMAGE') {
        void (async () => {
          try {
            const settings = await getSettings();
            const imageAnalysis = await analyzeImage(
              message.imageDataUrl,
              settings,
            );
            sendResponse({ ok: true, imageAnalysis });
          } catch (err) {
            sendResponse({
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Image analysis failed.',
            });
          }
        })();
        return true;
      }

      if (message.type === 'OPEN_SIDE_PANEL_WITH_ACTION') {
        void (async () => {
          try {
            const tabId = sender.tab?.id;
            const windowId = sender.tab?.windowId;
            if (tabId === undefined && windowId === undefined) {
              throw new Error('Could not identify the browser tab to open.');
            }

            const pendingActionPromise = setPendingPanelAction({
              tab: message.tab,
              claimText: message.claimText,
              autoScan: message.autoScan,
              createdAt: Date.now(),
            });
            let panelPromise: Promise<void>;
            if (tabId !== undefined) {
              panelPromise = chrome.sidePanel.open({ tabId });
            } else if (windowId !== undefined) {
              panelPromise = chrome.sidePanel.open({ windowId });
            } else {
              throw new Error('Could not identify the browser tab to open.');
            }
            const results = await Promise.allSettled([
              panelPromise,
              pendingActionPromise,
            ]);
            const failure = results.find(
              (result): result is PromiseRejectedResult =>
                result.status === 'rejected',
            );
            if (failure) {
              await setPendingPanelAction(null);
              throw failure.reason;
            }

            // Also broadcast in case the panel is already open
            broadcast({
              type: 'PANEL_ACTION',
              tab: message.tab,
              claimText: message.claimText,
              autoScan: message.autoScan,
            });

            sendResponse({ ok: true, message: 'Side panel opened.' });
          } catch (err) {
            sendResponse({
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Could not open side panel.',
            });
          }
        })();
        return true;
      }

      if (message.type === 'TEST_PROVIDER') {
        void (async () => {
          try {
            const msg = await testProviderConnection(message.settings);
            sendResponse({ ok: true, message: msg });
          } catch (err) {
            sendResponse({
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Provider connection failed.',
            });
          }
        })();
        return true;
      }

      return false;
    },
  );
});
