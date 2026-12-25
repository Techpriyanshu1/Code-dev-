import { useEffect, useRef, useState } from 'react';
import type { EditorView as CmEditorView } from '@codemirror/view';
import {
  Eye,
  FilePlus,
  Folder,
  FolderPlus,
  PanelLeft,
  Play,
  RefreshCw,
  Save,
  Search,
  Server,
  Square,
  Trash2,
  X,
  FileCode2,
  Pencil,
  CornerDownLeft,
} from 'lucide-react';
import type {
  DebugEntry,
  EditorSettings,
  ExecutionResult,
  FileEntry,
  LocalServerState,
  ProjectMeta,
} from '../types';
import { api } from '../api';
import {
  CodeMirrorEditor,
  triggerEditorGoToLine,
  triggerEditorSearch,
} from './CodeMirrorEditor';

interface OpenTab {
  path: string;
  content: string;
  savedContent: string;
}

interface EditorViewProps {
  project: ProjectMeta | null;
  settings: EditorSettings;
  isDark: boolean;
  serverState: LocalServerState | null;
  onStartServer: (projectId: string) => Promise<void>;
  onOpenPreview: (projectId: string, relFile?: string) => void;
  onLogDebug: (entry: Omit<DebugEntry, 'id' | 'timestamp'>) => void;
  onNotify: (msg: string) => void;
  onGoProjects: () => void;
}

export function EditorView({
  project,
  settings,
  isDark,
  serverState,
  onStartServer,
  onOpenPreview,
  onLogDebug,
  onNotify,
  onGoProjects,
}: EditorViewProps) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [showExplorer, setShowExplorer] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );
  const [explorerMode, setExplorerMode] = useState<'files' | 'search'>('files');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<{ file: string; line: number; text: string }>
  >([]);
  const [newItemMode, setNewItemMode] = useState<'file' | 'folder' | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState('');
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [showGoToLine, setShowGoToLine] = useState(false);
  const [goToLineValue, setGoToLineValue] = useState('');

  const [outputOpen, setOutputOpen] = useState(true);
  const [lastResult, setLastResult] = useState<ExecutionResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [scriptArgs, setScriptArgs] = useState('');

  const cmRef = useRef<CmEditorView | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  const activeTab = tabs.find((t) => t.path === activePath) || null;
  const isDirty = (t: OpenTab) => t.content !== t.savedContent;

  const refreshFiles = async (projId: string) => {
    try {
      const { files: list } = await api.listFiles(projId);
      setFiles(list);
      return list;
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to list files');
      return [];
    }
  };

  // Load project files & open initial file on project switch
  useEffect(() => {
    if (!project) return;
    setTabs([]);
    setActivePath(null);
    setLastResult(null);
    let cancelled = false;
    (async () => {
      const list = await refreshFiles(project.id);
      if (cancelled) return;
      const initial =
        project.lastOpenedFile && list.some((f) => f.path === project.lastOpenedFile && !f.isDirectory)
          ? project.lastOpenedFile
          : list.some((f) => f.path === project.entryFile && !f.isDirectory)
          ? project.entryFile
          : list.find((f) => !f.isDirectory)?.path;
      if (initial) {
        openFile(project.id, initial);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  const openFile = async (projId: string, filePath: string, jumpLine?: number) => {
    const existing = tabs.find((t) => t.path === filePath);
    if (existing) {
      setActivePath(filePath);
      if (jumpLine) {
        window.setTimeout(() => triggerEditorGoToLine(cmRef.current, jumpLine), 60);
      }
      if (window.innerWidth < 900) setShowExplorer(false);
      return;
    }
    try {
      const data = await api.readFile(projId, filePath);
      setTabs((prev) => [
        ...prev.filter((t) => t.path !== filePath),
        { path: filePath, content: data.content, savedContent: data.content },
      ]);
      setActivePath(filePath);
      if (jumpLine) {
        window.setTimeout(() => triggerEditorGoToLine(cmRef.current, jumpLine), 80);
      }
      if (window.innerWidth < 900) setShowExplorer(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to open file');
    }
  };

  const saveTab = async (tabToSave: OpenTab | null = activeTab, silent = false) => {
    if (!project || !tabToSave) return;
    try {
      await api.saveFile(project.id, tabToSave.path, tabToSave.content);
      setTabs((prev) =>
        prev.map((t) =>
          t.path === tabToSave.path ? { ...t, savedContent: tabToSave.content } : t
        )
      );
      if (!silent) onNotify(`Saved ${tabToSave.path}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleCodeChange = (nextVal: string) => {
    if (!activePath || !project) return;
    setTabs((prev) =>
      prev.map((t) => (t.path === activePath ? { ...t, content: nextVal } : t))
    );
    if (settings.autosave) {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
      const targetPath = activePath;
      autosaveTimerRef.current = window.setTimeout(async () => {
        try {
          await api.saveFile(project.id, targetPath, nextVal);
          setTabs((prev) =>
            prev.map((t) => (t.path === targetPath ? { ...t, savedContent: nextVal } : t))
          );
        } catch {
          // ignore transient autosave error
        }
      }, 900);
    }
  };

  const closeTab = (filePath: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.path !== filePath);
      if (activePath === filePath) {
        setActivePath(next.length > 0 ? next[next.length - 1].path : null);
      }
      return next;
    });
  };

  const handleRun = async () => {
    if (!project || !activeTab) return;
    await saveTab(activeTab, true);
    const lower = activeTab.path.toLowerCase();

    if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.css') || lower.endsWith('.js')) {
      onOpenPreview(project.id, lower.endsWith('.html') || lower.endsWith('.htm') ? activeTab.path : project.entryFile);
      return;
    }

    setOutputOpen(true);
    setIsRunning(true);

    if (lower.endsWith('.php')) {
      try {
        const res = await api.runPhp({
          projectId: project.id,
          filePath: activeTab.path,
          timeoutMs: settings.executionTimeoutSec * 1000,
        });
        setLastResult(res);
        if (res.stderr) {
          onLogDebug({
            category: 'error',
            source: 'PHP 8.3',
            message: res.stderr.trim(),
            file: activeTab.path,
            line: extractLineNumber(res.stderr),
            suggestion: 'Check syntax near the reported line (semicolons, quotes, or brackets).',
          });
        } else {
          onLogDebug({
            category: 'output',
            source: 'PHP 8.3',
            message: res.stdout.trim() || '(no output)',
            file: activeTab.path,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'PHP execution error';
        setLastResult({
          engine: 'php',
          stdout: '',
          stderr: msg,
          exitCode: 1,
          durationMs: 0,
          timedOut: false,
          cancelled: false,
        });
        onLogDebug({ category: 'error', source: 'PHP 8.3', message: msg, file: activeTab.path });
      } finally {
        setIsRunning(false);
      }
      return;
    }

    if (lower.endsWith('.py')) {
      const runId = `py-${Date.now()}`;
      setActiveRunId(runId);
      const args = scriptArgs
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      try {
        const res = await api.runPython({
          projectId: project.id,
          filePath: activeTab.path,
          args,
          timeoutMs: settings.executionTimeoutSec * 1000,
          runId,
        });
        setLastResult(res);
        if (res.stderr) {
          onLogDebug({
            category: 'error',
            source: 'Python 3',
            message: res.stderr.trim(),
            file: activeTab.path,
            line: extractLineNumber(res.stderr),
            suggestion: 'Inspect the traceback above for the failing line and exception type.',
          });
        } else {
          onLogDebug({
            category: 'output',
            source: 'Python 3',
            message: res.stdout.trim() || '(no output)',
            file: activeTab.path,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Python execution error';
        setLastResult({
          engine: 'python',
          stdout: '',
          stderr: msg,
          exitCode: 1,
          durationMs: 0,
          timedOut: false,
          cancelled: false,
        });
        onLogDebug({ category: 'error', source: 'Python 3', message: msg, file: activeTab.path });
      } finally {
        setIsRunning(false);
        setActiveRunId(null);
      }
      return;
    }

    // Fallback: open preview if HTML/PHP project, else notify
    setIsRunning(false);
    onNotify('Open a .py, .php, or .html file to execute.');
  };

  const handleStop = async () => {
    if (activeRunId) {
      await api.stopPython(activeRunId);
      setActiveRunId(null);
      setIsRunning(false);
      onNotify('Execution stopped');
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !newItemName.trim() || !newItemMode) return;
    const cleaned = newItemName.trim().replace(/^\/+/, '');
    try {
      if (newItemMode === 'folder') {
        await api.createFolder(project.id, cleaned);
        onNotify(`Created folder ${cleaned}`);
      } else {
        await api.saveFile(project.id, cleaned, '');
        await refreshFiles(project.id);
        await openFile(project.id, cleaned);
        onNotify(`Created file ${cleaned}`);
      }
      await refreshFiles(project.id);
      setNewItemName('');
      setNewItemMode(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create failed');
    }
  };

  const handleRenameItem = async (oldPath: string) => {
    if (!project || !renameTarget.trim() || renameTarget.trim() === oldPath) {
      setRenamingPath(null);
      return;
    }
    const nextPath = renameTarget.trim().replace(/^\/+/, '');
    try {
      await api.renamePath(project.id, oldPath, nextPath);
      setTabs((prev) =>
        prev.map((t) => (t.path === oldPath ? { ...t, path: nextPath } : t))
      );
      if (activePath === oldPath) setActivePath(nextPath);
      await refreshFiles(project.id);
      onNotify(`Renamed to ${nextPath}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rename failed');
    } finally {
      setRenamingPath(null);
    }
  };

  const handleDeleteItem = async (relPath: string) => {
    if (!project) return;
    try {
      await api.deletePath(project.id, relPath);
      closeTab(relPath);
      await refreshFiles(project.id);
      setConfirmDeletePath(null);
      onNotify(`Deleted ${relPath}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleProjectSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !searchQuery.trim()) return;
    try {
      const { matches } = await api.searchProject(project.id, searchQuery.trim());
      setSearchResults(matches);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Search failed');
    }
  };

  if (!project) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
        <FileCode2 className="w-10 h-10 text-[var(--cd-ink-muted)]" />
        <h2 className="text-xl font-semibold text-[var(--cd-ink)]">No project opened</h2>
        <p className="text-sm text-[var(--cd-ink-muted)] max-w-sm">
          Choose a project from Projects to start editing HTML, CSS, JavaScript, PHP, or Python.
        </p>
        <button
          type="button"
          onClick={onGoProjects}
          className="px-5 py-2.5 rounded-2xl text-sm font-semibold text-white bg-[var(--cd-accent)] cursor-pointer"
        >
          Browse Projects
        </button>
      </div>
    );
  }

  const activeIsPhp = activeTab?.path.toLowerCase().endsWith('.php');
  const activeIsPython = activeTab?.path.toLowerCase().endsWith('.py');
  const isServerForProject = serverState?.running && serverState.projectId === project.id;

  return (
    <div className="h-full flex flex-col bg-[var(--cd-canvas)] overflow-hidden">
      {/* Editor Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[var(--cd-surface)] border-b border-[var(--cd-border)] overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowExplorer((v) => !v)}
            title="Toggle Explorer"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              showExplorer
                ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]'
                : 'text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)]'
            }`}
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold text-[var(--cd-ink)] truncate max-w-[140px] sm:max-w-[220px] px-1">
            {project.name}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeIsPython && (
            <input
              type="text"
              value={scriptArgs}
              onChange={(e) => setScriptArgs(e.target.value)}
              placeholder="CLI args"
              className="hidden sm:block w-28 px-2.5 py-1.5 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-xs font-mono text-[var(--cd-ink)]"
            />
          )}

          <button
            type="button"
            onClick={() => triggerEditorSearch(cmRef.current)}
            title="Find & Replace (Ctrl+F)"
            className="p-2 rounded-xl text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowGoToLine((v) => !v)}
            title="Go to line"
            className="hidden sm:inline-flex p-2 rounded-xl text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
          >
            <CornerDownLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => saveTab(activeTab)}
            disabled={!activeTab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--cd-surface-alt)] text-[var(--cd-ink)] hover:opacity-85 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>

          {activeIsPhp && (
            <button
              type="button"
              onClick={() => onStartServer(project.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--cd-surface-alt)] text-[var(--cd-ink)] hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Server className="w-3.5 h-3.5" />
              {isServerForProject ? `:${serverState?.port}` : 'Start PHP Server'}
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenPreview(project.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--cd-surface-alt)] text-[var(--cd-ink)] hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>

          {isRunning ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRun}
              disabled={!activeTab}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {activeIsPhp ? 'Run Instant' : 'Run'}
            </button>
          )}
        </div>
      </div>

      {showGoToLine && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = parseInt(goToLineValue, 10);
            if (!isNaN(n)) triggerEditorGoToLine(cmRef.current, n);
            setShowGoToLine(false);
            setGoToLineValue('');
          }}
          className="flex items-center gap-2 px-4 py-2 bg-[var(--cd-surface-alt)] border-b border-[var(--cd-border)] text-xs"
        >
          <span className="text-[var(--cd-ink-muted)]">Go to line:</span>
          <input
            autoFocus
            type="number"
            min={1}
            value={goToLineValue}
            onChange={(e) => setGoToLineValue(e.target.value)}
            className="w-24 px-2 py-1 rounded-lg bg-[var(--cd-surface)] border border-[var(--cd-border)] font-mono text-[var(--cd-ink)]"
          />
          <button
            type="submit"
            className="px-3 py-1 rounded-lg bg-[var(--cd-accent)] text-white font-semibold cursor-pointer"
          >
            Jump
          </button>
          <button
            type="button"
            onClick={() => setShowGoToLine(false)}
            className="px-2 py-1 text-[var(--cd-ink-muted)] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Main Split Area */}
      <div className="flex-1 flex min-h-0 relative">
        {/* File Explorer */}
        {showExplorer && (
          <aside className="w-60 sm:w-64 shrink-0 bg-[var(--cd-surface)] border-r border-[var(--cd-border)] flex flex-col min-h-0 z-10 absolute md:static inset-y-0 left-0 shadow-xl md:shadow-none">
            <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--cd-border)]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setExplorerMode('files')}
                  className={`px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    explorerMode === 'files'
                      ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]'
                      : 'text-[var(--cd-ink-muted)]'
                  }`}
                >
                  Files
                </button>
                <button
                  type="button"
                  onClick={() => setExplorerMode('search')}
                  className={`px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    explorerMode === 'search'
                      ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]'
                      : 'text-[var(--cd-ink-muted)]'
                  }`}
                >
                  Find
                </button>
              </div>
              {explorerMode === 'files' && (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    title="New file"
                    onClick={() => {
                      setNewItemMode('file');
                      setNewItemName('');
                    }}
                    className="p-1.5 rounded-lg text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                  >
                    <FilePlus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="New folder"
                    onClick={() => {
                      setNewItemMode('folder');
                      setNewItemName('');
                    }}
                    className="p-1.5 rounded-lg text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Refresh files"
                    onClick={() => refreshFiles(project.id)}
                    className="p-1.5 rounded-lg text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {explorerMode === 'files' ? (
              <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
                {newItemMode && (
                  <form onSubmit={handleCreateItem} className="p-1.5 mb-1 space-y-1.5 bg-[var(--cd-surface-alt)] rounded-xl">
                    <input
                      autoFocus
                      type="text"
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      placeholder={newItemMode === 'file' ? 'path/file.py' : 'folder/name'}
                      className="w-full px-2 py-1 rounded-lg bg-[var(--cd-surface)] border border-[var(--cd-accent)] text-xs font-mono text-[var(--cd-ink)]"
                    />
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setNewItemMode(null)}
                        className="text-[11px] px-2 py-0.5 text-[var(--cd-ink-muted)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="text-[11px] px-2 py-0.5 rounded bg-[var(--cd-accent)] text-white font-semibold cursor-pointer"
                      >
                        Create
                      </button>
                    </div>
                  </form>
                )}

                {files.length === 0 ? (
                  <p className="text-xs text-[var(--cd-ink-muted)] p-3">Empty workspace.</p>
                ) : (
                  files.map((entry) => {
                    const depth = entry.path.split('/').length - 1;
                    const isSelected = activePath === entry.path;

                    if (renamingPath === entry.path) {
                      return (
                        <div key={entry.path} className="p-1 flex items-center gap-1">
                          <input
                            autoFocus
                            value={renameTarget}
                            onChange={(e) => setRenameTarget(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleRenameItem(entry.path);
                              if (e.key === 'Escape') setRenamingPath(null);
                            }}
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[var(--cd-canvas)] border border-[var(--cd-accent)] text-xs font-mono text-[var(--cd-ink)]"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameItem(entry.path)}
                            className="text-[11px] font-semibold text-[var(--cd-accent)] px-1 cursor-pointer"
                          >
                            OK
                          </button>
                        </div>
                      );
                    }

                    if (confirmDeletePath === entry.path) {
                      return (
                        <div
                          key={entry.path}
                          className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-xl bg-red-500/10 text-xs"
                        >
                          <span className="truncate text-red-600 dark:text-red-400">Delete {entry.name}?</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePath(null)}
                              className="px-1.5 py-0.5 text-[11px] text-[var(--cd-ink-muted)] cursor-pointer"
                            >
                              No
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(entry.path)}
                              className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Yes
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={entry.path}
                        style={{ paddingLeft: `${depth * 12 + 8}px` }}
                        className={`group flex items-center justify-between gap-1 pr-1.5 py-1.5 rounded-xl text-xs transition-colors ${
                          isSelected
                            ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] font-semibold'
                            : 'text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!entry.isDirectory) openFile(project.id, entry.path);
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {entry.isDirectory ? (
                            <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--cd-ink-muted)]" />
                          ) : (
                            <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          )}
                          <span className="truncate font-mono">{entry.name}</span>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            title="Rename"
                            onClick={() => {
                              setRenamingPath(entry.path);
                              setRenameTarget(entry.path);
                            }}
                            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Delete"
                            onClick={() => setConfirmDeletePath(entry.path)}
                            className="p-1 rounded hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0 p-2 space-y-2">
                <form onSubmit={handleProjectSearch} className="flex gap-1.5">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Find across project..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-xs text-[var(--cd-ink)]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--cd-accent)] text-white text-xs font-semibold cursor-pointer"
                  >
                    Go
                  </button>
                </form>
                <div className="flex-1 overflow-y-auto space-y-1">
                  {searchResults.length === 0 ? (
                    <p className="text-xs text-[var(--cd-ink-muted)] px-1">
                      Enter text to search all files in this workspace.
                    </p>
                  ) : (
                    searchResults.map((m, i) => (
                      <button
                        key={`${m.file}-${m.line}-${i}`}
                        type="button"
                        onClick={() => openFile(project.id, m.file, m.line)}
                        className="w-full text-left p-2 rounded-xl hover:bg-[var(--cd-surface-alt)] space-y-0.5 cursor-pointer"
                      >
                        <p className="text-[11px] font-mono font-semibold text-[var(--cd-accent)] truncate">
                          {m.file}:{m.line}
                        </p>
                        <p className="text-[11px] font-mono text-[var(--cd-ink-muted)] truncate">
                          {m.text}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </aside>
        )}

        {/* Code Area + Bottom Output */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Open Tabs Bar */}
          {tabs.length > 0 && (
            <div className="flex items-center gap-1 px-2 py-1.5 bg-[var(--cd-surface-alt)] border-b border-[var(--cd-border)] overflow-x-auto">
              {tabs.map((tab) => {
                const active = tab.path === activePath;
                const dirty = isDirty(tab);
                return (
                  <div
                    key={tab.path}
                    className={`flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl text-xs whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] font-semibold shadow-sm'
                        : 'text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActivePath(tab.path)}
                      className="font-mono flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{tab.path.split('/').pop()}</span>
                      {dirty && <span className="text-[var(--cd-accent)]">•</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => closeTab(tab.path)}
                      className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                      aria-label={`Close ${tab.path}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* CodeMirror Surface */}
          <div className="flex-1 min-h-0 bg-[var(--cd-surface)] overflow-hidden">
            {activeTab ? (
              <CodeMirrorEditor
                value={activeTab.content}
                filePath={activeTab.path}
                isDark={isDark}
                fontSize={settings.fontSize}
                tabSize={settings.tabSize}
                showLineNumbers={settings.lineNumbers}
                wordWrap={settings.wordWrap}
                onChange={handleCodeChange}
                onSave={() => saveTab(activeTab)}
                onRun={handleRun}
                editorRef={cmRef}
              />
            ) : (
              <div className="h-full flex items-center justify-center p-6 text-sm text-[var(--cd-ink-muted)]">
                Select a file from the explorer to start coding.
              </div>
            )}
          </div>

          {/* Output Panel */}
          {outputOpen && (
            <div className="h-48 sm:h-56 shrink-0 bg-[var(--cd-canvas)] border-t border-[var(--cd-border)] flex flex-col">
              <div className="flex items-center justify-between px-4 py-1.5 bg-[var(--cd-surface)] border-b border-[var(--cd-border)] text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-[var(--cd-ink)]">Output</span>
                  {lastResult && (
                    <span className="font-mono text-[var(--cd-ink-muted)] tabular-nums">
                      {lastResult.engine.toUpperCase()} · Exit {lastResult.exitCode ?? '?'} ·{' '}
                      {lastResult.durationMs}ms
                      {lastResult.timedOut ? ' · Timed out' : ''}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLastResult(null)}
                    className="text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputOpen(false)}
                    className="text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto p-3 font-mono text-xs whitespace-pre-wrap select-text">
                {isRunning ? (
                  <p className="text-[var(--cd-ink-muted)]">Executing script…</p>
                ) : !lastResult ? (
                  <p className="text-[var(--cd-ink-muted)]">
                    Press Run on a Python (.py) or PHP (.php) file to see live output here.
                    HTML/CSS/JS files open in the live WebView Preview.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {lastResult.stdout && (
                      <pre className="text-[var(--cd-ink)] whitespace-pre-wrap font-mono">{lastResult.stdout}</pre>
                    )}
                    {lastResult.stderr && (
                      <pre className="text-red-600 dark:text-red-400 whitespace-pre-wrap font-mono">
                        {lastResult.stderr}
                      </pre>
                    )}
                    {!lastResult.stdout && !lastResult.stderr && (
                      <p className="text-[var(--cd-ink-muted)]">(Program completed with no output.)</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          {!outputOpen && (
            <button
              type="button"
              onClick={() => setOutputOpen(true)}
              className="w-full py-1 px-4 text-left text-xs font-medium text-[var(--cd-ink-muted)] bg-[var(--cd-surface)] border-t border-[var(--cd-border)] hover:text-[var(--cd-ink)] cursor-pointer"
            >
              Show Output Panel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function extractLineNumber(stderr: string): number | undefined {
  const pyMatch = stderr.match(/line\s+(\d+)/i);
  if (pyMatch) return parseInt(pyMatch[1], 10);
  const phpMatch = stderr.match(/on\s+line\s+(\d+)/i);
  if (phpMatch) return parseInt(phpMatch[1], 10);
  return undefined;
}
