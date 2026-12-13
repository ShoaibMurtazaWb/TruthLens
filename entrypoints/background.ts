import type { BroadcastEvent, RuntimeRequest } from '../lib/messaging';
import { aggregateVerdict } from '../lib/pipeline/aggregate';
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

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const memoryCache = new Map<string, { verdict: ClaimVerdict; expiresAt: number }>();

function hashClaim(claim: string): string {
  const normalized = claim.trim().toLowerCase().replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `tl_cache_${(hash >>> 0).toString(16)}`;
}

async function getCachedVerdict(claim: string): Promise<ClaimVerdict | null> {
  const key = hashClaim(claim);
  const now = Date.now();

  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > now) {
    return { ...mem.verdict, cached: true };
  }

  try {
    const stored = await chrome.storage.session.get(key);
    const entry = stored[key] as
      | { verdict: ClaimVerdict; expiresAt: number }
      | undefined;
    if (entry && entry.expiresAt > now) {
      memoryCache.set(key, entry);
      return { ...entry.verdict, cached: true };
    }
  } catch {
    // Ignore session storage errors
  }

  return null;
}

async function setCachedVerdict(
  claim: string,
  verdict: ClaimVerdict,
): Promise<void> {
  const key = hashClaim(claim);
  const entry = { verdict, expiresAt: Date.now() + CACHE_TTL_MS };
  memoryCache.set(key, entry);
  try {
    await chrome.storage.session.set({ [key]: entry });
  } catch {
    // Ignore session storage quota errors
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
            if (!message.bypassCache) {
              const cached = await getCachedVerdict(message.claim);
              if (cached) {
                sendResponse({
                  ok: true,
                  verdict: { ...cached, id: message.claimId },
                });
                return;
              }
            }

            const settings = await getSettings();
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

            const rawEvidence = await retrieveEvidence(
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
              rawEvidence,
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
              precheck,
            );

            await setCachedVerdict(message.claim, verdict);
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

      if (message.type === 'OPEN_SIDE_PANEL_WITH_ACTION') {
        void (async () => {
          try {
            const tabId = sender.tab?.id;
            const windowId = sender.tab?.windowId;

            await setPendingPanelAction({
              tab: message.tab,
              claimText: message.claimText,
              autoScan: message.autoScan,
              createdAt: Date.now(),
            });

            if (tabId !== undefined) {
              await chrome.sidePanel.open({ tabId });
            } else if (windowId !== undefined) {
              await chrome.sidePanel.open({ windowId });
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
