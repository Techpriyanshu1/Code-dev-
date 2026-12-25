import { useEffect, useRef, useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import type { ProjectMeta, TerminalEntry, TerminalSession } from '../types';
import { api } from '../api';

const HISTORY_KEY = 'codedev-terminal-history-v1';

interface TerminalViewProps {
  project: ProjectMeta | null;
  onNotify: (msg: string) => void;
  onGoProjects: () => void;
}

function makeWelcomeSession(index: number): TerminalSession {
  return {
    id: `sess-${Date.now()}-${index}`,
    name: `Shell ${index}`,
    cwd: '',
    history: (() => {
      try {
        const raw = localStorage.getItem(HISTORY_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    })(),
    entries: [
      {
        id: `init-${Date.now()}`,
        type: 'info',
        text: "Code Dev Isolated Workspace Shell (no root). Type 'help' for supported commands.",
        timestamp: new Date().toLocaleTimeString(),
      },
    ],
  };
}

export function TerminalView({ project, onNotify, onGoProjects }: TerminalViewProps) {
  const [sessions, setSessions] = useState<TerminalSession[]>([makeWelcomeSession(1)]);
  const [activeId, setActiveId] = useState<string>(() => sessions[0]?.id || '');
  const [input, setInput] = useState('');
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [running, setRunning] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const activeSession = sessions.find((s) => s.id === activeId) || sessions[0];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeSession?.entries.length, running]);

  const updateSession = (id: string, fn: (s: TerminalSession) => TerminalSession) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? fn(s) : s)));
  };

  const runCommand = async (rawCmd: string) => {
    if (!project || !activeSession) return;
    const cmd = rawCmd.trim();
    if (!cmd) return;

    const nextHistory = [cmd, ...activeSession.history.filter((h) => h !== cmd)].slice(0, 100);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
    } catch {
      // ignore storage quota
    }

    const cmdEntry: TerminalEntry = {
      id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type: 'command',
      text: cmd,
      cwd: `/workspace${activeSession.cwd ? '/' + activeSession.cwd : ''}`,
      timestamp: new Date().toLocaleTimeString(),
    };

    updateSession(activeSession.id, (s) => ({
      ...s,
      history: nextHistory,
      entries: [...s.entries, cmdEntry],
    }));
    setInput('');
    setHistoryIndex(-1);
    setRunning(true);

    try {
      const res = await api.execTerminal(project.id, cmd, activeSession.cwd);
      updateSession(activeSession.id, (s) => {
        if (res.clear) {
          return { ...s, cwd: res.cwd, entries: [] };
        }
        const additions: TerminalEntry[] = [];
        if (res.stdout) {
          additions.push({
            id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            type: 'stdout',
            text: res.stdout,
            timestamp: new Date().toLocaleTimeString(),
          });
        }
        if (res.stderr) {
          additions.push({
            id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            type: 'stderr',
            text: res.stderr,
            timestamp: new Date().toLocaleTimeString(),
          });
        }
        return {
          ...s,
          cwd: res.cwd,
          entries: [...s.entries, ...additions],
        };
      });
    } catch (err) {
      updateSession(activeSession.id, (s) => ({
        ...s,
        entries: [
          ...s.entries,
          {
            id: `err-${Date.now()}`,
            type: 'stderr',
            text: err instanceof Error ? err.message : 'Terminal execution error',
            timestamp: new Date().toLocaleTimeString(),
          },
        ],
      }));
    } finally {
      setRunning(false);
      inputRef.current?.focus();
    }
  };

  const handleCopyAll = async () => {
    if (!activeSession) return;
    const text = activeSession.entries
      .map((e) => (e.type === 'command' ? `${e.cwd || '/workspace'} $ ${e.text}` : e.text))
      .join('\n');
    await navigator.clipboard.writeText(text).catch(() => {});
    onNotify('Terminal output copied');
  };

  const addSession = () => {
    const next = makeWelcomeSession(sessions.length + 1);
    setSessions((prev) => [...prev, next]);
    setActiveId(next.id);
  };

  const closeSession = (id: string) => {
    if (sessions.length <= 1) return;
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeId === id) setActiveId(next[next.length - 1].id);
      return next;
    });
  };

  if (!project) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
        <p className="text-base font-medium text-[var(--cd-ink)]">Open a project to launch the terminal</p>
        <button
          type="button"
          onClick={onGoProjects}
          className="px-4 py-2 rounded-2xl text-sm font-semibold text-white bg-[var(--cd-accent)] cursor-pointer"
        >
          Browse Projects
        </button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-[var(--cd-canvas)] overflow-hidden p-3 sm:p-5 gap-3">
      {/* Header & Session Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-2xl text-xs font-medium shrink-0 ${
                s.id === activeSession.id
                  ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] border border-[var(--cd-border)] font-semibold'
                  : 'text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)]'
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveId(s.id)}
                className="cursor-pointer whitespace-nowrap"
              >
                {s.name}
              </button>
              {sessions.length > 1 && (
                <button
                  type="button"
                  onClick={() => closeSession(s.id)}
                  className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={addSession}
            title="New terminal session"
            className="p-1.5 rounded-xl text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy
          </button>
          <button
            type="button"
            onClick={() => updateSession(activeSession.id, (s) => ({ ...s, entries: [] }))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Quick Command Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {['pwd', 'ls -la', 'help', 'python3 --version', 'php -v', 'find .'].map((quick) => (
          <button
            key={quick}
            type="button"
            onClick={() => runCommand(quick)}
            className="px-3 py-1 rounded-xl bg-[var(--cd-surface)] border border-[var(--cd-border)] text-xs font-mono text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {quick}
          </button>
        ))}
      </div>

      {/* Terminal Screen */}
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex-1 min-h-0 flex flex-col rounded-3xl bg-[#11161d] text-[#e6edf5] border border-[var(--cd-border)] overflow-hidden"
      >
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 font-mono text-xs sm:text-[13px] leading-relaxed space-y-1.5 select-text"
        >
          {activeSession.entries.map((entry) => {
            if (entry.type === 'command') {
              return (
                <div key={entry.id} className="flex flex-wrap gap-2">
                  <span className="text-[#7ca7ff] shrink-0">
                    codedev:{entry.cwd || '/workspace'} $
                  </span>
                  <span className="text-white break-all">{entry.text}</span>
                </div>
              );
            }
            if (entry.type === 'stderr') {
              return (
                <pre key={entry.id} className="text-[#fca5a5] whitespace-pre-wrap break-words font-mono">
                  {entry.text}
                </pre>
              );
            }
            if (entry.type === 'info') {
              return (
                <p key={entry.id} className="text-[#8ea0b8]">
                  {entry.text}
                </p>
              );
            }
            return (
              <pre key={entry.id} className="text-[#d7e2f0] whitespace-pre-wrap break-words font-mono">
                {entry.text}
              </pre>
            );
          })}
          {running && <p className="text-[#8ea0b8]">Running…</p>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runCommand(input);
          }}
          className="flex items-center gap-2 px-4 py-3 border-t border-[#232d3b] bg-[#0d1117]"
        >
          <span className="font-mono text-xs sm:text-[13px] text-[#7ca7ff] shrink-0">
            /workspace{activeSession.cwd ? '/' + activeSession.cwd : ''} $
          </span>
          <input
            ref={inputRef}
            autoFocus
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                const nextIdx = Math.min(historyIndex + 1, activeSession.history.length - 1);
                if (nextIdx >= 0 && activeSession.history[nextIdx]) {
                  setHistoryIndex(nextIdx);
                  setInput(activeSession.history[nextIdx]);
                }
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const nextIdx = historyIndex - 1;
                if (nextIdx < 0) {
                  setHistoryIndex(-1);
                  setInput('');
                } else {
                  setHistoryIndex(nextIdx);
                  setInput(activeSession.history[nextIdx] || '');
                }
              }
            }}
            placeholder="Enter command (e.g. ls, mkdir test, python3 main.py)"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent text-white font-mono text-xs sm:text-[13px] focus:outline-none placeholder:text-[#526075]"
          />
        </form>
      </div>
    </div>
  );
}
