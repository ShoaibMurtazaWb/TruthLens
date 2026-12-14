import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Save,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { sendRuntimeMessage } from '../../lib/messaging';
import { requestProviderHostPermission } from '../../lib/providers/permissions';
import { getSettings, saveSettings } from '../../lib/storage';
import {
  DEFAULT_SETTINGS,
  PROVIDER_PRESETS,
  type ProviderPreset,
  type ProviderSettings,
} from '../../lib/types';

export function App() {
  const [settings, setSettings] = useState<ProviderSettings>(DEFAULT_SETTINGS);
  const [showLlmKey, setShowLlmKey] = useState(false);
  const [showFcKey, setShowFcKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    void getSettings().then(setSettings);
  }, []);

  const handlePresetChange = (preset: ProviderPreset) => {
    const info = PROVIDER_PRESETS[preset];
    setSettings((prev) => ({
      ...prev,
      preset,
      baseUrl: info.baseUrl,
      model: info.defaultModel,
    }));
    setTestResult(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setTestResult(null);
    try {
      if (settings.apiKey.trim()) {
        await requestProviderHostPermission(settings.baseUrl);
      }
      await saveSettings(settings);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Could not save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      await requestProviderHostPermission(settings.baseUrl);
      const res = await sendRuntimeMessage({
        type: 'TEST_PROVIDER',
        settings,
      });
      if (res.ok && 'message' in res) {
        setTestResult({ ok: true, message: res.message });
      } else if (!res.ok) {
        setTestResult({ ok: false, message: res.error });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const presetInfo = PROVIDER_PRESETS[settings.preset];

  return (
    <div className="mx-auto max-w-2xl px-6 py-8">
      <header className="flex items-center gap-3 pb-6 border-b" style={{ borderColor: 'var(--tl-border)' }}>
        <div
          className="flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold"
          style={{
            backgroundColor: 'var(--tl-primary)',
            color: 'var(--tl-primary-fg)',
          }}
        >
          TL
        </div>
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            TruthLens Settings
          </h1>
          <p className="text-xs" style={{ color: 'var(--tl-text-muted)' }}>
            Keys stay in local extension storage. Your LLM key is sent to the
            configured provider; your Fact Check key is sent to Google Fact
            Check Tools. Claims are sent as searches to evidence sources, and
            claims plus retrieved snippets go to your LLM provider when AI
            verification is enabled. Article text is sent only when you opt in
            to AI claim extraction in the page tab, up to 9,000 characters.
          </p>
        </div>
      </header>

      <form onSubmit={handleSave} className="mt-6 space-y-6">
        {/* LLM Provider Section */}
        <section
          className="rounded-xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--tl-surface)',
            borderColor: 'var(--tl-border)',
          }}
        >
          <div>
            <h2 className="text-sm font-semibold">
              OpenAI-Compatible LLM Provider
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--tl-text-muted)' }}>
              Used for atomic claim extraction and evidence-grounded NLI
              synthesis. Without a key, TruthLens still runs Wikipedia + Fact
              Check keyword matching.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium mb-1">Provider</label>
              <select
                value={settings.preset}
                onChange={(e) =>
                  handlePresetChange(e.target.value as ProviderPreset)
                }
                className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--tl-accent)]"
                style={{
                  backgroundColor: 'var(--tl-bg)',
                  borderColor: 'var(--tl-border)',
                }}
              >
                {Object.entries(PROVIDER_PRESETS).map(([key, val]) => (
                  <option key={key} value={key}>
                    {val.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Model</label>
              <input
                type="text"
                value={settings.model}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, model: e.target.value }))
                }
                placeholder={presetInfo.defaultModel}
                className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--tl-accent)]"
                style={{
                  backgroundColor: 'var(--tl-bg)',
                  borderColor: 'var(--tl-border)',
                }}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Base URL</label>
            <input
              type="url"
              value={settings.baseUrl}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, baseUrl: e.target.value }))
              }
              placeholder={presetInfo.baseUrl}
              className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--tl-accent)]"
              style={{
                backgroundColor: 'var(--tl-bg)',
                borderColor: 'var(--tl-border)',
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">API Key</label>
            <div className="relative">
              <input
                type={showLlmKey ? 'text' : 'password'}
                value={settings.apiKey}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, apiKey: e.target.value }))
                }
                placeholder={presetInfo.placeholderKey}
                className="w-full rounded-lg border px-3 py-2 pr-9 text-xs outline-none focus:border-[var(--tl-accent)]"
                style={{
                  backgroundColor: 'var(--tl-bg)',
                  borderColor: 'var(--tl-border)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowLlmKey((s) => !s)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 cursor-pointer"
                aria-label={showLlmKey ? 'Hide API key' : 'Show API key'}
              >
                {showLlmKey ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void handleTest()}
              disabled={testing || !settings.apiKey.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:border-[var(--tl-accent)] disabled:opacity-45 cursor-pointer"
              style={{ borderColor: 'var(--tl-border)' }}
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
              Test connection
            </button>

            {testResult && (
              <span
                className="text-xs font-medium"
                style={{
                  color: testResult.ok
                    ? 'var(--tl-supported)'
                    : 'var(--tl-refuted)',
                }}
              >
                {testResult.message}
              </span>
            )}
          </div>
        </section>

        {/* Evidence Sources Section */}
        <section
          className="rounded-xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--tl-surface)',
            borderColor: 'var(--tl-border)',
          }}
        >
          <div>
            <h2 className="text-sm font-semibold">Evidence Sources</h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--tl-text-muted)' }}>
              Wikipedia and GDELT require no key. Adding a free Google Fact
              Check Tools API key unlocks ClaimReview fact-check matching.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium mb-1">
                Google Fact Check API Key (optional)
              </label>
              <div className="relative">
                <input
                  type={showFcKey ? 'text' : 'password'}
                  value={settings.factCheckApiKey}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      factCheckApiKey: e.target.value,
                    }))
                  }
                  placeholder="AIza..."
                  className="w-full rounded-lg border px-3 py-2 pr-9 text-xs outline-none focus:border-[var(--tl-accent)]"
                  style={{
                    backgroundColor: 'var(--tl-bg)',
                    borderColor: 'var(--tl-border)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowFcKey((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 cursor-pointer"
                  aria-label={showFcKey ? 'Hide key' : 'Show key'}
                >
                  {showFcKey ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Primary Language
              </label>
              <select
                value={settings.language}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, language: e.target.value }))
                }
                className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--tl-accent)]"
                style={{
                  backgroundColor: 'var(--tl-bg)',
                  borderColor: 'var(--tl-border)',
                }}
              >
                <option value="en">English (en)</option>
                <option value="es">Spanish (es)</option>
                <option value="fr">French (fr)</option>
                <option value="de">German (de)</option>
                <option value="ar">Arabic (ar)</option>
                <option value="ur">Urdu (ur)</option>
                <option value="hi">Hindi (hi)</option>
              </select>
            </div>
          </div>
        </section>

        {/* On-Page & Privacy Preferences */}
        <section
          className="rounded-xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--tl-surface)',
            borderColor: 'var(--tl-border)',
          }}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" style={{ color: 'var(--tl-accent)' }} />
            <h2 className="text-sm font-semibold">On-Page & Privacy</h2>
          </div>

          {(
            [
              {
                key: 'showIsland',
                label: 'Show floating TruthLens island on readable articles',
              },
              {
                key: 'showSelectionChip',
                label: 'Show "Check" chip when selecting 20+ characters',
              },
              {
                key: 'enableAiStyleBadge',
                label:
                  'Show secondary writing-style heuristic badge on extracted articles',
              },
            ] as const
          ).map(({ key, label }) => (
            <label
              key={key}
              className="flex items-center justify-between gap-3 py-1 text-xs cursor-pointer"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={settings[key]}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, [key]: e.target.checked }))
                }
                className="h-4 w-4 accent-[var(--tl-accent)]"
              />
            </label>
          ))}
        </section>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium transition-opacity disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: 'var(--tl-primary)',
              color: 'var(--tl-primary-fg)',
            }}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save settings'}
          </button>

          {savedNotice && (
            <span
              className="inline-flex items-center gap-1 text-xs font-medium"
              style={{ color: 'var(--tl-supported)' }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Saved to local storage
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
