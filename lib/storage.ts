import {
  DEFAULT_SETTINGS,
  type HistoryEntry,
  type PendingPanelAction,
  type ProviderSettings,
  ProviderSettingsSchema,
} from './types';

const SETTINGS_KEY = 'truthlens_settings';
const HISTORY_KEY = 'truthlens_history';
const PENDING_ACTION_KEY = 'truthlens_pending_action';
const MAX_HISTORY_ITEMS = 50;

export async function getSettings(): Promise<ProviderSettings> {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  const raw = result[SETTINGS_KEY];
  if (!raw) return { ...DEFAULT_SETTINGS };
  const parsed = ProviderSettingsSchema.safeParse({
    ...DEFAULT_SETTINGS,
    ...(typeof raw === 'object' ? raw : {}),
  });
  return parsed.success ? parsed.data : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings: ProviderSettings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function getHistory(): Promise<HistoryEntry[]> {
  const result = await chrome.storage.local.get(HISTORY_KEY);
  const raw = result[HISTORY_KEY];
  return Array.isArray(raw) ? (raw as HistoryEntry[]) : [];
}

export async function addHistoryEntry(entry: HistoryEntry): Promise<void> {
  const existing = await getHistory();
  const deduped = existing.filter(
    (item) => item.query.toLowerCase() !== entry.query.toLowerCase(),
  );
  const next = [entry, ...deduped].slice(0, MAX_HISTORY_ITEMS);
  await chrome.storage.local.set({ [HISTORY_KEY]: next });
}

export async function clearHistory(): Promise<void> {
  await chrome.storage.local.set({ [HISTORY_KEY]: [] });
}

export async function setPendingPanelAction(
  action: PendingPanelAction | null,
): Promise<void> {
  if (!action) {
    await chrome.storage.session.remove(PENDING_ACTION_KEY);
    return;
  }
  await chrome.storage.session.set({ [PENDING_ACTION_KEY]: action });
}

export async function consumePendingPanelAction(): Promise<PendingPanelAction | null> {
  const result = await chrome.storage.session.get(PENDING_ACTION_KEY);
  const action = result[PENDING_ACTION_KEY] as PendingPanelAction | undefined;
  if (action) {
    await chrome.storage.session.remove(PENDING_ACTION_KEY);
    // Ignore stale actions older than 30 seconds
    if (Date.now() - action.createdAt < 30_000) {
      return action;
    }
  }
  return null;
}
