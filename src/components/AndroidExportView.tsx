import { useState } from 'react';
import JSZip from 'jszip';
import { Download, FileCode2 } from 'lucide-react';
import { ANDROID_PROJECT_FILES } from '../data/androidProjectBundle';
import { CodeMirrorEditor } from './CodeMirrorEditor';

interface AndroidExportViewProps {
  isDark: boolean;
  onNotify: (msg: string) => void;
}

export function AndroidExportView({ isDark, onNotify }: AndroidExportViewProps) {
  const [selectedPath, setSelectedPath] = useState(ANDROID_PROJECT_FILES[0].path);
  const [downloading, setDownloading] = useState(false);

  const selectedFile =
    ANDROID_PROJECT_FILES.find((f) => f.path === selectedPath) || ANDROID_PROJECT_FILES[0];

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const zip = new JSZip();
      for (const file of ANDROID_PROJECT_FILES) {
        zip.file(`CodeDev/${file.path}`, file.content);
      }
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'code-dev-android-studio.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('Downloaded code-dev-android-studio.zip');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZIP export failed');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden p-4 sm:p-6 gap-4 max-w-7xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--cd-ink)]">
            Native Android Studio Project
          </h1>
          <p className="text-sm text-[var(--cd-ink-muted)]">
            Kotlin 2.0 · Jetpack Compose · Material 3 · Chaquopy 17.2.0 · PHP NDK JNI · API 26–35
          </p>
        </div>
        <button
          type="button"
          disabled={downloading}
          onClick={handleDownloadZip}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] disabled:opacity-50 self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {downloading ? 'Packaging…' : 'Download Android ZIP'}
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] overflow-hidden">
        {/* Source Tree */}
        <aside className="md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-[var(--cd-border)] overflow-y-auto max-h-48 md:max-h-none p-2 space-y-0.5">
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

        {/* Source Preview */}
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
