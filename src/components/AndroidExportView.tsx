import { useState } from 'react';
import JSZip from 'jszip';
import { Check, Copy, Download, FileCode2, ShieldCheck } from 'lucide-react';
import { ANDROID_PROJECT_FILES } from '../data/androidProjectBundle';
import { CodeMirrorEditor } from './CodeMirrorEditor';
import { CodeDevLogo } from './CodeDevLogo';

interface AndroidExportViewProps {
  isDark: boolean;
  onNotify: (msg: string) => void;
}

const PUBLIC_FEATURES_MARKDOWN = `# CODE DEV

Your complete development environment, directly on Android.

## Highlights
- **Pixel OS & Material 3 Design** — Clean light and dark themes with dynamic accent colors.
- **Multi-File Code Editor** — Syntax highlighting, line numbers, search & replace, auto-indent, code folding, and autosave.
- **HTML, CSS & JavaScript** — Build multi-page websites and preview live with desktop and mobile viewports.
- **PHP Execution** — Instant script runs plus a local loopback HTTP server with GET, POST, and session support.
- **Python 3 Support** — Run Python scripts and local modules offline directly on your device.
- **Interactive Workspace Terminal** — Manage files, folders, and run scripts in an isolated workspace.
- **Offline & Private** — No account required, no ads, no cloud execution, loopback-only networking by default.

## Installation
Download the latest signed APK from this repository's Releases section and install it on Android 8.0 or newer (API 26–35).
`;

export function AndroidExportView({ isDark, onNotify }: AndroidExportViewProps) {
  const [selectedPath, setSelectedPath] = useState(ANDROID_PROJECT_FILES[0].path);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedFile =
    ANDROID_PROJECT_FILES.find((f) => f.path === selectedPath) || ANDROID_PROJECT_FILES[0];

  const handleDownloadZip = async (endpoint: string, filename: string) => {
    setDownloading(true);
    try {
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      onNotify(`Downloaded ${filename}`);
    } catch {
      try {
        const zip = new JSZip();
        for (const file of ANDROID_PROJECT_FILES) {
          zip.file(file.path, file.content);
        }
        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        onNotify(`Downloaded ${filename}`);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ZIP export failed');
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyFeatures = async () => {
    await navigator.clipboard.writeText(PUBLIC_FEATURES_MARKDOWN).catch(() => {});
    setCopied(true);
    onNotify('Copied public features-only README');
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="h-full flex flex-col overflow-hidden p-4 sm:p-8 gap-5 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4">
          <CodeDevLogo className="w-12 h-12 shrink-0" elevated />
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--cd-ink)]">
              Android Release Kit
            </h1>
            <p className="text-sm text-[var(--cd-ink-muted)]">
              Complete project ZIP, ready-to-build Android Studio bundle (with prebuilt Pixel OS UI), and features-only README.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyFeatures}
            className="pixel-press inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            Copy Features README
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => handleDownloadZip('/api/project/export-zip', 'code-dev-full-project.zip')}
            className="pixel-press inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {downloading ? 'Packaging…' : 'Full Project ZIP'}
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => handleDownloadZip('/api/android/export-zip', 'code-dev-android-studio.zip')}
            className="pixel-press inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {downloading ? 'Packaging…' : 'Download Android ZIP'}
          </button>
        </div>
      </div>

      {/* Private-Source Distribution Guidance */}
      <div className="pixel-card rounded-[24px] p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
        <span className="w-9 h-9 rounded-2xl bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4 h-4" />
        </span>
        <p className="text-xs sm:text-[13px] text-[var(--cd-ink-muted)] leading-relaxed">
          Keep your source code in a <strong className="text-[var(--cd-ink)]">private repository</strong>.
          To distribute only the APK publicly, create a separate empty public repo containing only the
          copied features README above and upload the signed <code className="font-mono">app-release.apk</code>.
          R8 shrinking and class obfuscation (<code className="font-mono">proguard-rules.pro</code>) are enabled in the exported release config.
        </p>
      </div>

      {/* Source Inspector */}
      <div className="pixel-card flex-1 min-h-0 flex flex-col md:flex-row rounded-[28px] overflow-hidden">
        <aside className="md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-[var(--cd-border)] overflow-y-auto max-h-48 md:max-h-none p-2.5 space-y-0.5">
          {ANDROID_PROJECT_FILES.map((file) => {
            const active = file.path === selectedFile.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] font-semibold'
                    : 'text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)]'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span className="font-mono truncate">{file.path}</span>
              </button>
            );
          })}
        </aside>

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="px-4 py-2.5 border-b border-[var(--cd-border)] bg-[var(--cd-surface-alt)] shrink-0">
            <p className="font-mono text-xs font-semibold text-[var(--cd-ink)] truncate">
              {selectedFile.path}
            </p>
            <p className="text-xs text-[var(--cd-ink-muted)] truncate">
              {selectedFile.description}
            </p>
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            <CodeMirrorEditor
              value={selectedFile.content}
              filePath={selectedFile.path}
              isDark={isDark}
              fontSize={13}
              tabSize={4}
              showLineNumbers
              wordWrap={false}
              readOnly
            />
          </div>
        </div>
      </div>
    </div>
  );
}
