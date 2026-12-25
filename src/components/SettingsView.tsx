import type {
  AccentPreset,
  EditorSettings,
  RuntimeStatusResponse,
  ThemeMode,
} from '../types';
import { formatBytes } from '../api';

interface SettingsViewProps {
  settings: EditorSettings;
  status: RuntimeStatusResponse | null;
  onChange: (next: EditorSettings) => void;
}

const accents: Array<{ id: AccentPreset; label: string; swatch: string }> = [
  { id: 'cobalt', label: 'Pixel Cobalt', swatch: '#1b5cf0' },
  { id: 'sage', label: 'Sage Green', swatch: '#1f6f54' },
  { id: 'terracotta', label: 'Warm Clay', swatch: '#b84a27' },
  { id: 'iris', label: 'Soft Iris', swatch: '#5b46c6' },
];

export function SettingsView({ settings, status, onChange }: SettingsViewProps) {
  const update = <K extends keyof EditorSettings>(key: K, value: EditorSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--cd-ink)]">
          Settings
        </h1>
        <p className="text-sm text-[var(--cd-ink-muted)]">
          Configure editor ergonomics, Material You appearance, runtimes, and storage.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-6 space-y-6">
        <h2 className="text-base font-semibold text-[var(--cd-ink)]">Appearance</h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[var(--cd-ink)]">Theme</p>
            <p className="text-xs text-[var(--cd-ink-muted)]">
              Light, dark, or match your device setting
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-[var(--cd-surface-alt)] w-fit">
            {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => update('themeMode', mode)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize cursor-pointer ${
                  settings.themeMode === mode
                    ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] shadow-sm'
                    : 'text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-sm font-medium text-[var(--cd-ink)]">Dynamic Color Accent</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {accents.map((acc) => {
              const active = settings.accentPreset === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => update('accentPreset', acc.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl border text-left text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]'
                      : 'border-[var(--cd-border)] bg-[var(--cd-canvas)] text-[var(--cd-ink)]'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full shrink-0"
                    style={{ backgroundColor: acc.swatch }}
                  />
                  <span className="truncate">{acc.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Editor */}
      <section className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-6 space-y-5">
        <h2 className="text-base font-semibold text-[var(--cd-ink)]">Editor</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <label className="space-y-1.5">
            <span className="text-sm font-medium text-[var(--cd-ink)]">
              Font Size ({settings.fontSize}px)
            </span>
            <input
              type="range"
              min={12}
              max={22}
              value={settings.fontSize}
              onChange={(e) => update('fontSize', Number(e.target.value))}
              className="w-full accent-[var(--cd-accent)]"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-sm font-medium text-[var(--cd-ink)]">Tab Size</span>
            <select
              value={settings.tabSize}
              onChange={(e) => update('tabSize', Number(e.target.value))}
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm text-[var(--cd-ink)]"
            >
              <option value={2}>2 spaces</option>
              <option value={4}>4 spaces</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-sm font-medium text-[var(--cd-ink)]">
              Execution Timeout ({settings.executionTimeoutSec}s)
            </span>
            <input
              type="range"
              min={3}
              max={30}
              value={settings.executionTimeoutSec}
              onChange={(e) => update('executionTimeoutSec', Number(e.target.value))}
              className="w-full accent-[var(--cd-accent)]"
            />
          </label>
        </div>

        <div className="divide-y divide-[var(--cd-border)] pt-2">
          {[
            { key: 'lineNumbers' as const, label: 'Line Numbers', desc: 'Show gutter line numbers' },
            { key: 'wordWrap' as const, label: 'Word Wrap', desc: 'Wrap long lines inside the viewport' },
            { key: 'autosave' as const, label: 'Autosave', desc: 'Persist edits automatically after 0.9s' },
          ].map((item) => (
            <div key={item.key} className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--cd-ink)]">{item.label}</p>
                <p className="text-xs text-[var(--cd-ink-muted)]">{item.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings[item.key]}
                onClick={() => update(item.key, !settings[item.key])}
                className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer ${
                  settings[item.key] ? 'bg-[var(--cd-accent)]' : 'bg-[var(--cd-border)]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    settings[item.key] ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Runtimes & Storage */}
      <section className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-6 space-y-4">
        <h2 className="text-base font-semibold text-[var(--cd-ink)]">Runtime &amp; Storage</h2>
        <div className="divide-y divide-[var(--cd-border)] text-sm">
          <div className="py-3 flex justify-between gap-4">
            <span className="text-[var(--cd-ink-muted)]">Python Engine</span>
            <span className="font-mono text-[var(--cd-ink)] text-right">
              {status?.python.available ? `CPython ${status.python.version}` : 'Unavailable'}
            </span>
          </div>
          <div className="py-3 flex justify-between gap-4">
            <span className="text-[var(--cd-ink-muted)]">PHP Engine</span>
            <span className="font-mono text-[var(--cd-ink)] text-right">
              {status?.php.available ? `PHP ${status.php.version} (WebAssembly)` : 'Unavailable'}
            </span>
          </div>
          <div className="py-3 flex justify-between gap-4">
            <span className="text-[var(--cd-ink-muted)]">Workspace Path</span>
            <span className="font-mono text-[var(--cd-ink)] text-right">
              {status?.storage.workspacePath || '.codedev-workspace'}
            </span>
          </div>
          <div className="py-3 flex justify-between gap-4">
            <span className="text-[var(--cd-ink-muted)]">Used Storage</span>
            <span className="font-mono tabular-nums text-[var(--cd-ink)] text-right">
              {status ? formatBytes(status.storage.usedBytes) : '—'}
            </span>
          </div>
        </div>
      </section>

      {/* About & Credits */}
      <section className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-6 space-y-3">
        <h2 className="text-base font-semibold text-[var(--cd-ink)]">About CODE DEV</h2>
        <p className="text-sm text-[var(--cd-ink-muted)] leading-relaxed">
          Your complete development environment, directly on Android. No mandatory accounts, no
          advertisements, no cloud compilers, and loopback-only local servers by default.
        </p>
        <div className="pt-2 border-t border-[var(--cd-border)] text-sm space-y-1.5">
          <div className="flex justify-between gap-4">
            <span className="text-[var(--cd-ink-muted)]">Creator &amp; Brand Owner</span>
            <span className="font-medium text-[var(--cd-ink)]">u30216997</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-[var(--cd-ink-muted)]">Core Engineering Contributor</span>
            <span className="font-medium text-[var(--cd-ink)]">Code Dev Architecture Team</span>
          </div>
        </div>
        <p className="text-xs text-[var(--cd-ink-muted)] pt-1">
          Open-source components: CodeMirror 6 (MIT) · SQLite 3 (Public Domain) · PHP WebAssembly
          (GPL-2.0+) · Chaquopy 17.2.0 (MIT) · Jetpack Compose &amp; Material 3 (Apache 2.0) · JSZip (MIT).
        </p>
      </section>
    </div>
  );
}
