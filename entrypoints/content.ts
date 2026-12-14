import { isProbablyReaderable, Readability } from '@mozilla/readability';
import { sendRuntimeMessage } from '../lib/messaging';
import { estimateAiStyleSignal } from '../lib/pipeline/aiStyle';
import { getSettings } from '../lib/storage';
import type { ArticleExtract } from '../lib/types';

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_idle',
  main() {
    let shadowHost: HTMLDivElement | null = null;
    let shadowRoot: ShadowRoot | null = null;
    let islandEl: HTMLDivElement | null = null;
    let selectionChipEl: HTMLButtonElement | null = null;
    let currentSelection = '';
    let islandDismissed = false;

    function extractArticle(includeAiBadge: boolean): ArticleExtract | null {
      try {
        const clone = document.cloneNode(true) as Document;
        const parsed = new Readability(clone).parse();
        if (!parsed || !parsed.textContent?.trim()) return null;

        const cleanText = parsed.textContent.replace(/\s+/g, ' ').trim();
        const wordCount = cleanText.split(' ').filter(Boolean).length;
        if (wordCount < 40) return null;

        return {
          title: parsed.title || document.title || 'Untitled page',
          byline: parsed.byline || undefined,
          siteName:
            parsed.siteName ||
            window.location.hostname.replace(/^www\./, ''),
          url: window.location.href,
          excerpt: parsed.excerpt || undefined,
          textContent: cleanText.slice(0, 18000),
          wordCount,
          aiStyleSignal: includeAiBadge
            ? estimateAiStyleSignal(cleanText.slice(0, 8000))
            : undefined,
        };
      } catch {
        return null;
      }
    }

    function ensureShadowRoot(): ShadowRoot {
      if (shadowRoot) return shadowRoot;
      shadowHost = document.createElement('div');
      shadowHost.id = 'truthlens-shadow-host';
      shadowHost.style.all = 'initial';
      shadowHost.style.position = 'fixed';
      shadowHost.style.zIndex = '2147483647';
      shadowHost.style.pointerEvents = 'none';
      shadowHost.style.inset = '0';
      document.documentElement.appendChild(shadowHost);

      shadowRoot = shadowHost.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        :host {
          all: initial;
          font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
        }
        .tl-island {
          pointer-events: auto;
          position: fixed;
          right: 18px;
          bottom: 18px;
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 6px 8px;
          border-radius: 9999px;
          background: rgba(20, 24, 33, 0.92);
          color: #f8fafc;
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
          backdrop-filter: blur(10px);
          font-size: 12px;
          line-height: 1;
          opacity: 1;
          transform: translateY(0) scale(1);
          transition: opacity 220ms ease-out, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
          @starting-style {
            opacity: 0;
            transform: translateY(10px) scale(0.96);
          }
        }
        .tl-btn {
          appearance: none;
          border: none;
          background: transparent;
          color: #e2e8f0;
          font-size: 12px;
          font-weight: 500;
          padding: 6px 10px;
          border-radius: 9999px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          transition: background-color 140ms ease, color 140ms ease;
        }
        .tl-btn:hover {
          background: rgba(255, 255, 255, 0.12);
          color: #ffffff;
        }
        .tl-btn-primary {
          background: #3b82f6;
          color: #ffffff;
          font-weight: 600;
        }
        .tl-btn-primary:hover {
          background: #2563eb;
        }
        .tl-close {
          padding: 5px 7px;
          color: #94a3b8;
          font-size: 14px;
        }
        .tl-chip {
          pointer-events: auto;
          position: fixed;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 11px;
          border-radius: 9999px;
          border: 1px solid rgba(255, 255, 255, 0.18);
          background: #1d4ed8;
          color: #ffffff;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
          opacity: 1;
          transform: translateY(0);
          transition: opacity 150ms ease, transform 150ms ease;
          @starting-style {
            opacity: 0;
            transform: translateY(4px);
          }
        }
        .tl-chip:hover {
          background: #1e40af;
        }
        @media (prefers-reduced-motion: reduce) {
          .tl-island, .tl-chip {
            transition: none !important;
          }
        }
      `;
      shadowRoot.appendChild(style);
      return shadowRoot;
    }

    function openPanelWithAction(
      tab: 'check' | 'page',
      options?: { claimText?: string; autoScan?: boolean },
    ): Promise<void> {
      return sendRuntimeMessage({
        type: 'OPEN_SIDE_PANEL_WITH_ACTION',
        tab,
        claimText: options?.claimText,
        autoScan: options?.autoScan,
      }).then((response) => {
        if (!response.ok) throw new Error(response.error);
      });
    }

    function requestPanelAction(
      button: HTMLButtonElement,
      tab: 'check' | 'page',
      options?: { claimText?: string; autoScan?: boolean },
      onSuccess?: () => void,
    ) {
      button.disabled = true;
      button.textContent = 'Opening...';
      void openPanelWithAction(tab, options)
        .then(() => onSuccess?.())
        .catch((error: unknown) => {
          button.disabled = false;
          button.textContent = 'Retry';
          button.title =
            error instanceof Error
              ? error.message
              : 'TruthLens could not open the side panel.';
        });
    }

    function hideSelectionChip() {
      if (selectionChipEl) {
        selectionChipEl.remove();
        selectionChipEl = null;
      }
    }

    function showSelectionChip(text: string, rect: DOMRect) {
      const root = ensureShadowRoot();
      hideSelectionChip();

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'tl-chip';
      chip.textContent = '✓ Check claim';

      const top = Math.max(8, Math.min(window.innerHeight - 44, rect.bottom + 8));
      const left = Math.max(8, Math.min(window.innerWidth - 140, rect.left));
      chip.style.top = `${top}px`;
      chip.style.left = `${left}px`;

      chip.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        requestPanelAction(
          chip,
          'check',
          { claimText: text },
          hideSelectionChip,
        );
      });

      root.appendChild(chip);
      selectionChipEl = chip;
    }

    function mountIsland() {
      if (islandDismissed || islandEl) return;
      const root = ensureShadowRoot();

      const island = document.createElement('div');
      island.className = 'tl-island';
      island.setAttribute('role', 'region');
      island.setAttribute('aria-label', 'TruthLens quick actions');

      const scanBtn = document.createElement('button');
      scanBtn.type = 'button';
      scanBtn.className = 'tl-btn tl-btn-primary';
      scanBtn.textContent = 'Scan page';
      scanBtn.addEventListener('click', () => {
        requestPanelAction(scanBtn, 'page', { autoScan: true });
      });

      const panelBtn = document.createElement('button');
      panelBtn.type = 'button';
      panelBtn.className = 'tl-btn';
      panelBtn.textContent = 'Open panel';
      panelBtn.addEventListener('click', () => {
        requestPanelAction(panelBtn, 'check');
      });

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'tl-btn tl-close';
      closeBtn.setAttribute('aria-label', 'Dismiss TruthLens island');
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', () => {
        islandDismissed = true;
        island.remove();
        islandEl = null;
      });

      island.append(scanBtn, panelBtn, closeBtn);
      root.appendChild(island);
      islandEl = island;
    }

    // Listen for messages from Side Panel
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'GET_PAGE_ARTICLE') {
        void getSettings().then((settings) => {
          const article = extractArticle(settings.enableAiStyleBadge);
          sendResponse({ ok: true, article });
        });
        return true;
      }
      return false;
    });

    // Selection chip handler (20+ characters)
    const handleSelectionChange = () => {
      void getSettings().then((settings) => {
        if (!settings.showSelectionChip) {
          hideSelectionChip();
          return;
        }
        const sel = window.getSelection();
        const text = sel?.toString().trim() ?? '';
        if (text.length < 20 || !sel || sel.rangeCount === 0) {
          currentSelection = '';
          hideSelectionChip();
          return;
        }
        if (text === currentSelection && selectionChipEl) return;
        currentSelection = text;
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          hideSelectionChip();
          return;
        }
        showSelectionChip(text.slice(0, 600), rect);
      });
    };

    document.addEventListener('mouseup', () => {
      setTimeout(handleSelectionChange, 15);
    });
    document.addEventListener('keyup', (e) => {
      if (e.key === 'Shift' || e.key.startsWith('Arrow')) {
        setTimeout(handleSelectionChange, 15);
      }
    });
    document.addEventListener('mousedown', (e) => {
      if (shadowHost && !shadowHost.contains(e.target as Node)) {
        // Let mouseup re-evaluate if a new selection was made
        setTimeout(() => {
          const text = window.getSelection()?.toString().trim() ?? '';
          if (text.length < 20) hideSelectionChip();
        }, 20);
      }
    });

    // Show floating island when article is detected
    void getSettings().then((settings) => {
      if (settings.showIsland && isProbablyReaderable(document)) {
        mountIsland();
      }
    });
  },
});
