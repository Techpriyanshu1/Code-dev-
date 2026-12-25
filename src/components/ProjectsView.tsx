import { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Copy,
  Download,
  FilePlus,
  FolderOpen,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ProjectMeta, ProjectType } from '../types';
import { api, formatBytes, formatRelativeTime } from '../api';
import { isNativeAndroid, nativeApi } from '../nativeBridge';

interface ProjectsViewProps {
  projects: ProjectMeta[];
  activeProjectId: string | null;
  onRefresh: () => Promise<void>;
  onOpenProject: (project: ProjectMeta) => void;
  onNotify: (msg: string) => void;
}

interface DraftFile {
  id: string;
  name: string;
  content: string;
}

function getAutoFolderFiles(type: ProjectType, title: string): DraftFile[] {
  const safeTitle = title.trim() || 'My Project';
  if (type === 'html') {
    return [
      {
        id: 'f-1',
        name: 'index.html',
        content: `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>${safeTitle}</title>\n  <link rel="stylesheet" href="style.css" />\n</head>\n<body>\n  <h1>${safeTitle}</h1>\n  <script src="script.js"></script>\n</body>\n</html>\n`,
      },
      {
        id: 'f-2',
        name: 'style.css',
        content: `body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  padding: 2rem;\n}\n`,
      },
      {
        id: 'f-3',
        name: 'script.js',
        content: `console.log('${safeTitle} ready');\n`,
      },
    ];
  }
  if (type === 'php') {
    return [
      {
        id: 'f-1',
        name: 'index.php',
        content: `<?php\necho "<h1>${safeTitle}</h1>";\n?>\n`,
      },
      {
        id: 'f-2',
        name: 'style.css',
        content: `body {\n  font-family: system-ui, sans-serif;\n  padding: 2rem;\n}\n`,
      },
      {
        id: 'f-3',
        name: 'api.php',
        content: `<?php\nheader('Content-Type: application/json');\necho json_encode(['status' => 'ok', 'app' => '${safeTitle}']);\n?>\n`,
      },
    ];
  }
  if (type === 'python') {
    return [
      {
        id: 'f-1',
        name: 'main.py',
        content: `from utils import greet\n\nif __name__ == "__main__":\n    print(greet("${safeTitle}"))\n`,
      },
      {
        id: 'f-2',
        name: 'utils.py',
        content: `def greet(name: str) -> str:\n    return f"Hello from {name}!"\n`,
      },
      {
        id: 'f-3',
        name: 'requirements.txt',
        content: `# Add verified packages here\n`,
      },
    ];
  }
  return [{ id: 'f-1', name: 'app.txt', content: '' }];
}

export function ProjectsView({
  projects,
  activeProjectId,
  onRefresh,
  onOpenProject,
  onNotify,
}: ProjectsViewProps) {
  const [filter, setFilter] = useState<'all' | ProjectType>('all');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  // Standard (default): single file name only — zero index.html / css / js added
  const [creationMode, setCreationMode] = useState<'simple' | 'pro'>('simple');
  const [simpleFileName, setSimpleFileName] = useState('');

  // Pro Mode: full editable folder & custom files/code
  const [proProjectName, setProProjectName] = useState('');
  const [proType, setProType] = useState<ProjectType>('html');
  const [proAutoFolder, setProAutoFolder] = useState(true);
  const [draftFiles, setDraftFiles] = useState<DraftFile[]>(() =>
    getAutoFolderFiles('html', 'My Project')
  );
  const [activeDraftId, setActiveDraftId] = useState<string>('f-1');

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const visible = projects.filter((p) => {
    const matchType = filter === 'all' || p.type === filter;
    const matchText =
      !search.trim() ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.description.toLowerCase().includes(search.toLowerCase());
    return matchType && matchText;
  });

  const activeDraft = draftFiles.find((d) => d.id === activeDraftId) || draftFiles[0];

  const handleSelectProType = (nextType: ProjectType) => {
    setProType(nextType);
    if (proAutoFolder) {
      const next = getAutoFolderFiles(nextType, proProjectName || 'My Project');
      setDraftFiles(next);
      setActiveDraftId(next[0].id);
    }
  };

  const handleAddDraftFile = () => {
    const id = `f-${Date.now()}`;
    setDraftFiles((prev) => [...prev, { id, name: 'new_file.txt', content: '' }]);
    setActiveDraftId(id);
  };

  const handleRemoveDraftFile = (id: string) => {
    if (draftFiles.length <= 1) return;
    setDraftFiles((prev) => {
      const next = prev.filter((d) => d.id !== id);
      if (activeDraftId === id) setActiveDraftId(next[0].id);
      return next;
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (creationMode === 'simple') {
        const cleaned = simpleFileName.trim();
        if (!cleaned) {
          onNotify('Please enter a file name');
          setBusy(false);
          return;
        }
        const { project } = await api.createProject({
          name: cleaned,
          fileName: cleaned,
        });
        await onRefresh();
        setCreating(false);
        setSimpleFileName('');
        onNotify(`Created "${project.entryFile}"`);
        onOpenProject(project);
      } else {
        const fileMap: Record<string, string> = {};
        for (const f of draftFiles) {
          const cleanName = f.name.trim().replace(/^\/+/, '');
          if (cleanName) fileMap[cleanName] = f.content;
        }
        if (Object.keys(fileMap).length === 0) {
          onNotify('Add at least one file in Pro Mode');
          setBusy(false);
          return;
        }
        const { project } = await api.createProject({
          name: proProjectName.trim() || Object.keys(fileMap)[0],
          type: proType,
          files: fileMap,
        });
        await onRefresh();
        setCreating(false);
        setProProjectName('');
        onNotify(`Created "${project.name}" (${Object.keys(fileMap).length} files)`);
        onOpenProject(project);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (id: string) => {
    if (!renameValue.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      await api.updateProject(id, { name: renameValue.trim() });
      await onRefresh();
      onNotify('Project renamed');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rename failed');
    } finally {
      setRenamingId(null);
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      const { project } = await api.duplicateProject(id);
      await onRefresh();
      onNotify(`Duplicated as "${project.name}"`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Duplicate failed');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteProject(id);
      await onRefresh();
      setConfirmDeleteId(null);
      onNotify('Project deleted');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setBusy(true);
      const zip = await JSZip.loadAsync(file);
      const files: Record<string, string> = {};
      const entries = Object.values(zip.files);
      for (const entry of entries) {
        if (entry.dir) continue;
        const cleaned = entry.name.replace(/^[^/]+\//, (m) => {
          const hasCommonRoot = entries.every((x) => x.name.startsWith(m));
          return hasCommonRoot ? '' : m;
        });
        if (!cleaned || cleaned.includes('..')) continue;
        files[cleaned] = await entry.async('string');
      }
      const baseName = file.name.replace(/\.zip$/i, '') || 'Imported Project';
      const { project } = await api.importProject(baseName, files);
      await onRefresh();
      onNotify(`Imported "${project.name}" (${Object.keys(files).length} files)`);
      onOpenProject(project);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZIP import failed');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-10 py-8 sm:py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--cd-ink)]">
            Projects
          </h1>
          <p className="text-sm text-[var(--cd-ink-muted)]">
            Start with a single file name or use Pro Mode for full customizable folders.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={handleImportZip}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="pixel-press inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Import ZIP
          </button>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="pixel-press inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Project
          </button>
        </div>
      </div>

      {/* Create Form: Standard (File Name Only) vs Pro Mode (Full Editable Folder) */}
      {creating && (
        <form
          onSubmit={handleCreate}
          className="pixel-card rounded-[28px] p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--cd-ink)]">
              {creationMode === 'simple' ? 'New File Project' : 'Pro Workspace Builder'}
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--cd-surface-alt)]">
              <button
                type="button"
                onClick={() => setCreationMode('simple')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  creationMode === 'simple'
                    ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] shadow-sm'
                    : 'text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)]'
                }`}
              >
                Simple
              </button>
              <button
                type="button"
                onClick={() => setCreationMode('pro')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  creationMode === 'pro'
                    ? 'bg-[var(--cd-accent)] text-white shadow-sm'
                    : 'text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Pro Mode
              </button>
            </div>
          </div>

          {creationMode === 'simple' ? (
            <div className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--cd-ink-muted)]">File Name</span>
                <input
                  autoFocus
                  type="text"
                  value={simpleFileName}
                  onChange={(e) => setSimpleFileName(e.target.value)}
                  placeholder="e.g. app.py, home.php, page.html, or notes.txt"
                  className="w-full px-4 py-3 rounded-2xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm font-mono text-[var(--cd-ink)] focus:outline-none focus:border-[var(--cd-accent)]"
                />
              </label>
              <p className="text-xs text-[var(--cd-ink-muted)]">
                Creates only this single empty file — no extra index.html, CSS, or JS files are added.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-[var(--cd-ink-muted)]">Folder / Project Name</span>
                  <input
                    autoFocus
                    type="text"
                    value={proProjectName}
                    onChange={(e) => setProProjectName(e.target.value)}
                    placeholder="e.g. My Full App"
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm text-[var(--cd-ink)] focus:outline-none focus:border-[var(--cd-accent)]"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-[var(--cd-ink-muted)]">Auto-Generate Folder Preset</span>
                  <select
                    value={proType}
                    onChange={(e) => handleSelectProType(e.target.value as ProjectType)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm text-[var(--cd-ink)] focus:outline-none focus:border-[var(--cd-accent)]"
                  >
                    <option value="html">HTML Folder (index.html, style.css, script.js)</option>
                    <option value="php">PHP Folder (index.php, style.css, api.php)</option>
                    <option value="python">Python Folder (main.py, utils.py, requirements.txt)</option>
                    <option value="empty">Custom Single File</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--cd-ink-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proAutoFolder}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setProAutoFolder(next);
                      if (next) {
                        const preset = getAutoFolderFiles(proType, proProjectName || 'My Project');
                        setDraftFiles(preset);
                        setActiveDraftId(preset[0].id);
                      }
                    }}
                    className="accent-[var(--cd-accent)] rounded"
                  />
                  Auto-fill folder files when changing preset
                </label>
                <button
                  type="button"
                  onClick={handleAddDraftFile}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] cursor-pointer"
                >
                  <FilePlus className="w-3.5 h-3.5" />
                  Add File
                </button>
              </div>

              {/* Editable File List + Code Preview */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-2xl border border-[var(--cd-border)] bg-[var(--cd-canvas)] p-3">
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {draftFiles.map((f) => {
                    const selected = activeDraft?.id === f.id;
                    return (
                      <div
                        key={f.id}
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl ${
                          selected ? 'bg-[var(--cd-surface)] shadow-sm' : 'hover:bg-[var(--cd-surface)]/60'
                        }`}
                      >
                        <input
                          type="text"
                          value={f.name}
                          onFocus={() => setActiveDraftId(f.id)}
                          onChange={(e) =>
                            setDraftFiles((prev) =>
                              prev.map((item) =>
                                item.id === f.id ? { ...item, name: e.target.value } : item
                              )
                            )
                          }
                          className="flex-1 min-w-0 bg-transparent text-xs font-mono text-[var(--cd-ink)] focus:outline-none"
                          aria-label="Draft file name"
                        />
                        {draftFiles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftFile(f.id)}
                            title="Remove file"
                            className="p-1 rounded text-[var(--cd-ink-muted)] hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="md:col-span-2 flex flex-col gap-1.5">
                  <span className="text-[11px] font-mono text-[var(--cd-ink-muted)] px-1">
                    Editing: {activeDraft?.name || ''}
                  </span>
                  <textarea
                    value={activeDraft?.content || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftFiles((prev) =>
                        prev.map((item) =>
                          item.id === activeDraft?.id ? { ...item, content: val } : item
                        )
                      );
                    }}
                    rows={8}
                    placeholder="Write or customize starter code for this file..."
                    spellCheck={false}
                    className="w-full flex-1 px-3 py-2.5 rounded-xl bg-[var(--cd-surface)] border border-[var(--cd-border)] font-mono text-xs text-[var(--cd-ink)] focus:outline-none focus:border-[var(--cd-accent)] resize-y"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-4 py-2 rounded-full text-sm font-medium text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || (creationMode === 'simple' && !simpleFileName.trim())}
              className="pixel-press px-5 py-2.5 rounded-full text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              {creationMode === 'simple' ? 'Create File' : 'Create Pro Workspace'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[var(--cd-ink-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter projects..."
            className="w-full pl-11 pr-4 py-2.5 rounded-full bg-[var(--cd-surface)] border border-[var(--cd-border)] text-sm text-[var(--cd-ink)] focus:outline-none focus:border-[var(--cd-accent)]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--cd-surface-alt)] overflow-x-auto">
          {(['all', 'html', 'php', 'python', 'empty'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab
                  ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] shadow-sm'
                  : 'text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)]'
              }`}
            >
              {tab === 'all' ? 'All' : tab.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Project List */}
      {visible.length === 0 ? (
        <div className="pixel-card rounded-[28px] p-10 text-center space-y-2">
          <p className="text-base font-medium text-[var(--cd-ink)]">No matching projects</p>
          <p className="text-sm text-[var(--cd-ink-muted)]">
            Try clearing the filter or create a new project.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visible.map((project) => {
            const isActive = project.id === activeProjectId;
            return (
              <div
                key={project.id}
                className={`pixel-card rounded-[28px] p-5 flex flex-col justify-between gap-4 ${
                  isActive ? 'border-[var(--cd-accent)]' : ''
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    {renamingId === project.id ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRename(project.id);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="flex-1 px-2.5 py-1 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-accent)] text-sm text-[var(--cd-ink)]"
                        />
                        <button
                          type="button"
                          onClick={() => handleRename(project.id)}
                          className="text-xs font-semibold text-[var(--cd-accent)] px-2 py-1 cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenProject(project)}
                        className="text-left group cursor-pointer"
                      >
                        <h3 className="text-base font-semibold text-[var(--cd-ink)] group-hover:text-[var(--cd-accent)] transition-colors">
                          {project.name}
                        </h3>
                      </button>
                    )}
                    <span className="text-xs font-mono font-medium text-[var(--cd-ink-muted)] shrink-0">
                      {project.type.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--cd-ink-muted)] line-clamp-2">
                    {project.description}
                  </p>
                  <p className="text-xs text-[var(--cd-ink-muted)] tabular-nums">
                    {project.entryFile} · {formatBytes(project.sizeBytes || 0)} · Updated{' '}
                    {formatRelativeTime(project.updatedAt)}
                    {isActive ? ' · Active' : ''}
                  </p>
                </div>

                {confirmDeleteId === project.id ? (
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--cd-border)]">
                    <span className="text-xs font-medium text-red-600 dark:text-red-400">
                      Delete this project and all files?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-1.5 rounded-full text-xs font-medium text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(project.id)}
                        className="px-3 py-1.5 rounded-full text-xs font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--cd-border)]">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project)}
                      className="pixel-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Open
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Rename"
                        onClick={() => {
                          setRenamingId(project.id);
                          setRenameValue(project.name);
                        }}
                        className="p-2 rounded-full text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate"
                        onClick={() => handleDuplicate(project.id)}
                        className="p-2 rounded-full text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      {isNativeAndroid() ? (
                        <button
                          type="button"
                          title="Export ZIP"
                          onClick={async () => {
                            try {
                              const { files } = await nativeApi.exportProjectFiles(project.id);
                              const zip = new JSZip();
                              for (const [rel, content] of Object.entries(files)) {
                                zip.file(rel, content);
                              }
                              const blob = await zip.generateAsync({ type: 'blob' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `${project.id}.zip`;
                              a.click();
                              setTimeout(() => URL.revokeObjectURL(url), 1500);
                              onNotify(`Exported ${project.name}.zip`);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Export failed');
                            }
                          }}
                          className="p-2 rounded-full text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      ) : (
                        <a
                          href={`/api/projects/${encodeURIComponent(project.id)}/export`}
                          download={`${project.id}.zip`}
                          title="Export ZIP"
                          className="p-2 rounded-full text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)]"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      )}
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => setConfirmDeleteId(project.id)}
                        className="p-2 rounded-full text-[var(--cd-ink-muted)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
