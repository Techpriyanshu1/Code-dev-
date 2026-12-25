import { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Copy,
  Download,
  FolderOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ProjectMeta, ProjectType } from '../types';
import { api, formatBytes, formatRelativeTime } from '../api';

interface ProjectsViewProps {
  projects: ProjectMeta[];
  activeProjectId: string | null;
  onRefresh: () => Promise<void>;
  onOpenProject: (project: ProjectMeta) => void;
  onNotify: (msg: string) => void;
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
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<ProjectType>('html');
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      const { project } = await api.createProject(newName.trim(), newType);
      await onRefresh();
      setCreating(false);
      setNewName('');
      onNotify(`Created "${project.name}"`);
      onOpenProject(project);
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
        // Strip single top-level directory if present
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
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--cd-ink)]">
            Projects
          </h1>
          <p className="text-sm text-[var(--cd-ink-muted)]">
            Create, organize, import, and export local coding workspaces.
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
            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Import ZIP
          </button>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Project
          </button>
        </div>
      </div>

      {/* Create Form */}
      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-[var(--cd-ink)]">Create New Project</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-[var(--cd-ink-muted)]">Project Name</span>
              <input
                autoFocus
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Portfolio Site or API Script"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm text-[var(--cd-ink)] focus:outline-none focus:border-[var(--cd-accent)]"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-[var(--cd-ink-muted)]">Template</span>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as ProjectType)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm text-[var(--cd-ink)] focus:outline-none focus:border-[var(--cd-accent)]"
              >
                <option value="html">HTML Website (index.html, style.css, script.js)</option>
                <option value="php">PHP Website (index.php, instant.php, style.css)</option>
                <option value="python">Python Project (main.py, helpers.py, requirements.txt)</option>
                <option value="empty">Empty Project (README.md)</option>
              </select>
            </label>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-4 py-2 rounded-xl text-sm font-medium text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !newName.trim()}
              className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              Create Workspace
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[var(--cd-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter projects..."
            className="w-full pl-10 pr-4 py-2 rounded-2xl bg-[var(--cd-surface)] border border-[var(--cd-border)] text-sm text-[var(--cd-ink)] focus:outline-none focus:border-[var(--cd-accent)]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-2xl bg-[var(--cd-surface-alt)] overflow-x-auto">
          {(['all', 'html', 'php', 'python', 'empty'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
        <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-10 text-center space-y-2">
          <p className="text-base font-medium text-[var(--cd-ink)]">No matching projects</p>
          <p className="text-sm text-[var(--cd-ink-muted)]">
            Try clearing the filter or create a new project from a template.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visible.map((project) => {
            const isActive = project.id === activeProjectId;
            return (
              <div
                key={project.id}
                className={`rounded-3xl bg-[var(--cd-surface)] border p-5 flex flex-col justify-between gap-4 ${
                  isActive ? 'border-[var(--cd-accent)]' : 'border-[var(--cd-border)]'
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
                          className="flex-1 px-2.5 py-1 rounded-lg bg-[var(--cd-canvas)] border border-[var(--cd-accent)] text-sm text-[var(--cd-ink)]"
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
                        className="px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--cd-ink-muted)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(project.id)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] transition-colors cursor-pointer"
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
                        className="p-2 rounded-xl text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate"
                        onClick={() => handleDuplicate(project.id)}
                        className="p-2 rounded-xl text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <a
                        href={`/api/projects/${encodeURIComponent(project.id)}/export`}
                        download={`${project.id}.zip`}
                        title="Export ZIP"
                        className="p-2 rounded-xl text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)]"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => setConfirmDeleteId(project.id)}
                        className="p-2 rounded-xl text-[var(--cd-ink-muted)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--cd-surface-alt)] cursor-pointer"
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
