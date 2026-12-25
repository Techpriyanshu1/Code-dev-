import { useEffect, useState } from 'react';
import { Copy, ExternalLink, Play, RotateCw, Square, Trash2 } from 'lucide-react';
import type { LocalServerState, ProjectMeta } from '../types';
import { api } from '../api';

interface ServerManagerViewProps {
  projects: ProjectMeta[];
  activeProject: ProjectMeta | null;
  serverState: LocalServerState | null;
  onServerUpdate: (next: LocalServerState) => void;
  onOpenPreview: (projectId: string) => void;
  onNotify: (msg: string) => void;
}

export function ServerManagerView({
  projects,
  activeProject,
  serverState,
  onServerUpdate,
  onOpenPreview,
  onNotify,
}: ServerManagerViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    serverState?.projectId || activeProject?.id || projects[0]?.id || ''
  );
  const [portInput, setPortInput] = useState<string>(String(serverState?.port || 8080));
  const [busy, setBusy] = useState(false);
  const [uptimeText, setUptimeText] = useState('0s');

  useEffect(() => {
    if (!selectedId && activeProject) setSelectedId(activeProject.id);
  }, [activeProject, selectedId]);

  // Poll server state & live uptime when running
  useEffect(() => {
    const id = window.setInterval(async () => {
      try {
        const fresh = await api.getServerStatus();
        onServerUpdate(fresh);
        if (fresh.running && fresh.startedAt) {
          const sec = Math.max(0, Math.floor((Date.now() - new Date(fresh.startedAt).getTime()) / 1000));
          const m = Math.floor(sec / 60);
          const s = sec % 60;
          setUptimeText(m > 0 ? `${m}m ${s}s` : `${s}s`);
        } else {
          setUptimeText('0s');
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [onServerUpdate]);

  const handleStart = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const port = parseInt(portInput, 10) || 8080;
      const st = await api.startServer(selectedId, port);
      onServerUpdate(st);
      setPortInput(String(st.port));
      onNotify(`Server started at ${st.url}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to start server');
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    setBusy(true);
    try {
      const st = await api.stopServer();
      onServerUpdate(st);
      onNotify('Server stopped');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Stop failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRestart = async () => {
    setBusy(true);
    try {
      const port = parseInt(portInput, 10) || 8080;
      const st = await api.restartServer(selectedId || undefined, port);
      onServerUpdate(st);
      setPortInput(String(st.port));
      onNotify(`Server restarted at ${st.url}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restart failed');
    } finally {
      setBusy(false);
    }
  };

  const running = Boolean(serverState?.running);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--cd-ink)]">
          Localhost Server Manager
        </h1>
        <p className="text-sm text-[var(--cd-ink-muted)]">
          Serve complete PHP 8.3 and static HTML projects strictly on loopback (127.0.0.1).
        </p>
      </div>

      {/* Controls & Project Picker */}
      <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-1.5 md:col-span-2">
            <span className="text-xs font-medium text-[var(--cd-ink-muted)]">Document Root Project</span>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm text-[var(--cd-ink)]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.type.toUpperCase()})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--cd-ink-muted)]">Loopback Port</span>
            <input
              type="number"
              min={1024}
              max={65535}
              value={portInput}
              onChange={(e) => setPortInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm font-mono tabular-nums text-[var(--cd-ink)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!running ? (
            <button
              type="button"
              disabled={busy || !selectedId}
              onClick={handleStart}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Start PHP Server
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleStop}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                <Square className="w-4 h-4" />
                Stop Server
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleRestart}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-semibold bg-[var(--cd-surface-alt)] text-[var(--cd-ink)] cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                Restart
              </button>
              <button
                type="button"
                onClick={() => serverState?.projectId && onOpenPreview(serverState.projectId)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-semibold bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                Open Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  if (serverState?.url) {
                    navigator.clipboard.writeText(serverState.url).catch(() => {});
                    onNotify(`Copied ${serverState.url}`);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-medium bg-[var(--cd-surface-alt)] text-[var(--cd-ink)] cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                Copy URL
              </button>
            </>
          )}
        </div>

        {/* Status Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[var(--cd-border)]">
          <div>
            <p className="text-xs text-[var(--cd-ink-muted)]">Status</p>
            <p className="text-base font-semibold text-[var(--cd-ink)] mt-0.5">
              {running ? 'Running' : 'Stopped'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--cd-ink-muted)]">Address</p>
            <p className="text-base font-mono tabular-nums font-semibold text-[var(--cd-ink)] mt-0.5">
              {running ? serverState?.url : '127.0.0.1 —'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--cd-ink-muted)]">Requests · Errors</p>
            <p className="text-base font-mono tabular-nums font-semibold text-[var(--cd-ink)] mt-0.5">
              {serverState?.requestCount || 0} · {serverState?.errorCount || 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--cd-ink-muted)]">Uptime</p>
            <p className="text-base font-mono tabular-nums font-semibold text-[var(--cd-ink)] mt-0.5">
              {running ? uptimeText : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Server Logs */}
      <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--cd-border)]">
          <h2 className="text-sm font-semibold text-[var(--cd-ink)]">Server Logs</h2>
          <button
            type="button"
            onClick={async () => {
              await api.clearServerLogs();
              if (serverState) onServerUpdate({ ...serverState, logs: [] });
            }}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Logs
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[var(--cd-border)] font-mono text-xs">
          {!serverState?.logs || serverState.logs.length === 0 ? (
            <p className="p-6 text-[var(--cd-ink-muted)] font-sans text-sm">
              Start the loopback server and open a preview to inspect HTTP requests and PHP errors.
            </p>
          ) : (
            serverState.logs.map((log) => (
              <div key={log.id} className="px-5 py-2.5 flex items-start gap-3">
                <span className="text-[var(--cd-ink-muted)] tabular-nums shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
                <span
                  className={`shrink-0 font-semibold ${
                    log.level === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : log.level === 'request'
                      ? 'text-[var(--cd-accent)]'
                      : 'text-[var(--cd-ink-muted)]'
                  }`}
                >
                  {log.level.toUpperCase()}
                </span>
                <span className="text-[var(--cd-ink)] break-all">{log.message}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <p className="text-xs text-[var(--cd-ink-muted)]">
        Security default: servers bind exclusively to <code>127.0.0.1</code> and never expose your
        projects over Wi-Fi. On Android 14/15, persistent background serving requires a Foreground Service notification.
      </p>
    </div>
  );
}
