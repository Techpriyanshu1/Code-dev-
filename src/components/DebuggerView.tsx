import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { DebugEntry } from '../types';

interface DebuggerViewProps {
  entries: DebugEntry[];
  onClear: () => void;
}

export function DebuggerView({ entries, onClear }: DebuggerViewProps) {
  const [filter, setFilter] = useState<'all' | 'error' | 'warning' | 'output' | 'server'>('all');

  const filtered = entries.filter((e) => filter === 'all' || e.category === filter);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--cd-ink)]">
            Debug Console
          </h1>
          <p className="text-sm text-[var(--cd-ink-muted)]">
            Syntax errors, Python tracebacks, PHP diagnostics, WebView console, and server logs.
          </p>
        </div>

        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] self-start cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          Clear Console
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-2xl bg-[var(--cd-surface-alt)] w-fit max-w-full overflow-x-auto">
        {(['all', 'error', 'warning', 'output', 'server'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              filter === tab
                ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] shadow-sm'
                : 'text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)]'
            }`}
          >
            {tab === 'all' ? 'All' : `${tab[0].toUpperCase()}${tab.slice(1)}s`.replace('Outputs', 'Output').replace('Servers', 'Server')}
          </button>
        ))}
      </div>

      <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] divide-y divide-[var(--cd-border)] overflow-hidden">
        {filtered.length === 0 ? (
          <p className="p-8 text-sm text-[var(--cd-ink-muted)] text-center">
            No {filter === 'all' ? 'diagnostic' : filter} entries yet. Run a script or preview a project to populate logs.
          </p>
        ) : (
          filtered.map((entry) => (
            <div key={entry.id} className="p-5 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--cd-ink-muted)]">
                <span
                  className={`font-semibold ${
                    entry.category === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : entry.category === 'warning'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-[var(--cd-accent)]'
                  }`}
                >
                  {entry.category.toUpperCase()}
                </span>
                <span>·</span>
                <span className="font-medium text-[var(--cd-ink)]">{entry.source}</span>
                {entry.file && (
                  <>
                    <span>·</span>
                    <span className="font-mono">
                      {entry.file}
                      {entry.line ? `:${entry.line}` : ''}
                    </span>
                  </>
                )}
                <span>·</span>
                <span className="tabular-nums">{entry.timestamp}</span>
              </div>
              <pre className="font-mono text-xs text-[var(--cd-ink)] whitespace-pre-wrap break-words">
                {entry.message}
              </pre>
              {entry.suggestion && (
                <p className="text-xs text-[var(--cd-ink-muted)] pt-1">
                  Suggested action: {entry.suggestion}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
