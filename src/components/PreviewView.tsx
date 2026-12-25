import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Monitor,
  RefreshCw,
  Smartphone,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { DebugEntry, LocalServerState, ProjectMeta } from '../types';
import { isNativeAndroid, nativeApi } from '../nativeBridge';

interface PreviewViewProps {
  project: ProjectMeta | null;
  initialFile?: string;
  serverState: LocalServerState | null;
  onLogDebug: (entry: Omit<DebugEntry, 'id' | 'timestamp'>) => void;
  onBackToEditor: () => void;
}

interface ConsoleLine {
  id: string;
  level: 'log' | 'warn' | 'error';
  message: string;
  time: string;
}

export function PreviewView({
  project,
  initialFile,
  serverState,
  onLogDebug,
  onBackToEditor,
}: PreviewViewProps) {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([]);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [subPath, setSubPath] = useState(initialFile || '');
  const [nativeHtml, setNativeHtml] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    setSubPath(initialFile || '');
  }, [initialFile, project?.id]);

  useEffect(() => {
    if (!project || !isNativeAndroid()) {
      setNativeHtml(null);
      return;
    }
    if (serverState?.running && serverState.projectId === project.id) {
      setNativeHtml(null);
      return;
    }
    let cancelled = false;
    nativeApi
      .buildPreviewHtml(project.id, subPath || project.entryFile)
      .then((res) => {
        if (!cancelled) setNativeHtml(res.html);
      })
      .catch((err) => {
        if (!cancelled) {
          setNativeHtml(`<pre style="padding:20px;font-family:monospace">${String(err)}</pre>`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [project, subPath, reloadNonce, serverState?.running, serverState?.projectId]);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (!event.data || event.data.source !== 'codedev-preview') return;
      const level: 'log' | 'warn' | 'error' =
        event.data.level === 'error'
          ? 'error'
          : event.data.level === 'warn'
          ? 'warn'
          : 'log';
      const msg = String(event.data.message || '');
      setConsoleLines((prev) => [
        ...prev.slice(-149),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          level,
          message: msg,
          time: new Date().toLocaleTimeString(),
        },
      ]);
      if (level === 'error' || level === 'warn') {
        onLogDebug({
          category: level === 'error' ? 'error' : 'warning',
          source: 'WebView JS',
          message: msg,
          file: subPath || project?.entryFile,
        });
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onLogDebug, project?.entryFile, subPath]);

  if (!project) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
        <p className="text-base font-medium text-[var(--cd-ink)]">Select a project to preview</p>
        <button
          type="button"
          onClick={onBackToEditor}
          className="px-4 py-2 rounded-2xl text-sm font-semibold text-white bg-[var(--cd-accent)] cursor-pointer"
        >
          Go to Editor
        </button>
      </div>
    );
  }

  const normalizedSub = subPath.replace(/^\/+/, '');
  const useNativeServerUrl =
    isNativeAndroid() && serverState?.running && serverState.projectId === project.id && serverState.url;
  const iframeSrc = useNativeServerUrl
    ? `${serverState.url}${normalizedSub}?_r=${reloadNonce}`
    : `/preview/${encodeURIComponent(project.id)}/${normalizedSub}?_r=${reloadNonce}`;
  const displayUrl =
    serverState?.running && serverState.projectId === project.id && serverState.url
      ? `${serverState.url}${normalizedSub}`
      : `http://127.0.0.1:${serverState?.port || 8080}/${normalizedSub}`;

  return (
    <div className="h-full flex flex-col bg-[var(--cd-canvas)] overflow-hidden">
      {/* Browser Bar */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[var(--cd-surface)] border-b border-[var(--cd-border)]">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Back"
            onClick={() => {
              try {
                iframeRef.current?.contentWindow?.history.back();
              } catch {
                // cross-origin guard
              }
            }}
            className="p-2 rounded-xl text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Forward"
            onClick={() => {
              try {
                iframeRef.current?.contentWindow?.history.forward();
              } catch {
                // cross-origin guard
              }
            }}
            className="p-2 rounded-xl text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Reload preview"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="p-2 rounded-xl text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setReloadNonce((n) => n + 1);
          }}
          className="flex-1 min-w-[160px] flex items-center px-3 py-1.5 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-xs font-mono text-[var(--cd-ink)]"
        >
          <span className="truncate flex-1">{displayUrl}</span>
          {!isNativeAndroid() && (
            <a
              href={iframeSrc}
              target="_blank"
              rel="noreferrer"
              title="Open in new tab"
              className="ml-2 text-[var(--cd-ink-muted)] hover:text-[var(--cd-accent)]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </form>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--cd-surface-alt)] shrink-0">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            title="Desktop viewport"
            className={`p-1.5 rounded-lg cursor-pointer ${
              viewport === 'desktop'
                ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] shadow-sm'
                : 'text-[var(--cd-ink-muted)]'
            }`}
          >
            <Monitor className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            title="Mobile viewport (390px)"
            className={`p-1.5 rounded-lg cursor-pointer ${
              viewport === 'mobile'
                ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] shadow-sm'
                : 'text-[var(--cd-ink-muted)]'
            }`}
          >
            <Smartphone className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setConsoleOpen((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
            consoleOpen
              ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]'
              : 'bg-[var(--cd-surface-alt)] text-[var(--cd-ink-muted)]'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          Console ({consoleLines.length})
        </button>
      </div>

      {/* Live Preview Canvas */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4 overflow-auto">
        <div
          className={`h-full bg-white rounded-2xl overflow-hidden border border-[var(--cd-border)] shadow-sm transition-all ${
            viewport === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
          }`}
        >
          <iframe
            ref={iframeRef}
            title={`Preview: ${project.name}`}
            src={nativeHtml === null ? iframeSrc : undefined}
            srcDoc={nativeHtml !== null ? nativeHtml : undefined}
            sandbox="allow-scripts allow-forms allow-modals allow-same-origin"
            className="w-full h-full border-0 bg-white"
          />
        </div>
      </div>

      {/* JS Console Drawer */}
      {consoleOpen && (
        <div className="h-40 shrink-0 bg-[var(--cd-surface)] border-t border-[var(--cd-border)] flex flex-col">
          <div className="flex items-center justify-between px-4 py-1.5 border-b border-[var(--cd-border)] text-xs">
            <span className="font-semibold text-[var(--cd-ink)]">WebView Console</span>
            <button
              type="button"
              onClick={() => setConsoleLines([])}
              className="inline-flex items-center gap-1 text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-1">
            {consoleLines.length === 0 ? (
              <p className="text-[var(--cd-ink-muted)]">
                JavaScript console.log messages and runtime errors from the preview appear here.
              </p>
            ) : (
              consoleLines.map((line) => (
                <div
                  key={line.id}
                  className={`flex items-start gap-2 ${
                    line.level === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : line.level === 'warn'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-[var(--cd-ink)]'
                  }`}
                >
                  <span className="text-[var(--cd-ink-muted)] tabular-nums shrink-0">{line.time}</span>
                  <span className="whitespace-pre-wrap break-words">{line.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
