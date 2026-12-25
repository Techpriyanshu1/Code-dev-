import { useCallback, useEffect, useState } from 'react';
import {
  Bug,
  Code2,
  Database,
  Eye,
  Folder,
  Home,
  Package,
  Server,
  Settings,
  Smartphone,
  TerminalSquare,
} from 'lucide-react';
import type {
  DebugEntry,
  EditorSettings,
  LocalServerState,
  NavTab,
  ProjectMeta,
  ProjectType,
  RuntimeStatusResponse,
} from './types';
import { api } from './api';
import { CodeDevLogo } from './components/CodeDevLogo';
import { HomeView } from './components/HomeView';
import { ProjectsView } from './components/ProjectsView';
import { EditorView } from './components/EditorView';
import { PreviewView } from './components/PreviewView';
import { TerminalView } from './components/TerminalView';
import { ServerManagerView } from './components/ServerManagerView';
import { DebuggerView } from './components/DebuggerView';
import { PackagesView } from './components/PackagesView';
import { DatabaseManagerView } from './components/DatabaseManagerView';
import { AndroidExportView } from './components/AndroidExportView';
import { SettingsView } from './components/SettingsView';

const SETTINGS_KEY = 'codedev-settings-v1';
const DEFAULT_SETTINGS: EditorSettings = {
  fontSize: 14,
  tabSize: 2,
  lineNumbers: true,
  wordWrap: false,
  autosave: true,
  themeMode: 'system',
  accentPreset: 'cobalt',
  executionTimeoutSec: 10,
};

function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const primaryNav: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'projects', label: 'Projects', icon: Folder },
  { id: 'editor', label: 'Editor', icon: Code2 },
  { id: 'terminal', label: 'Terminal', icon: TerminalSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const toolNav: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'preview', label: 'Preview', icon: Eye },
  { id: 'server', label: 'Local Server', icon: Server },
  { id: 'database', label: 'phpMyAdmin', icon: Database },
  { id: 'debugger', label: 'Debugger', icon: Bug },
  { id: 'packages', label: 'Packages', icon: Package },
  { id: 'android', label: 'Android Project', icon: Smartphone },
];

export default function App() {
  const [tab, setTab] = useState<NavTab>('home');
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<RuntimeStatusResponse | null>(null);
  const [serverState, setServerState] = useState<LocalServerState | null>(null);
  const [debugEntries, setDebugEntries] = useState<DebugEntry[]>([]);
  const [settings, setSettings] = useState<EditorSettings>(loadSettings);
  const [toast, setToast] = useState<string | null>(null);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const isDark =
    settings.themeMode === 'dark' || (settings.themeMode === 'system' && systemDark);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.setAttribute('data-accent', settings.accentPreset);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [isDark, settings]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const logDebug = useCallback((entry: Omit<DebugEntry, 'id' | 'timestamp'>) => {
    setDebugEntries((prev) => [
      {
        ...entry,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
      },
      ...prev.slice(0, 199),
    ]);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [projRes, statusRes] = await Promise.all([api.getProjects(), api.getStatus()]);
      setProjects(projRes.projects);
      setStatus(statusRes);
      setServerState(statusRes.server);
      setActiveProjectId((cur) => {
        if (cur && projRes.projects.some((p) => p.id === cur)) return cur;
        return projRes.projects[0]?.id || null;
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to connect to workspace server');
    }
  }, [notify]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;

  const handleOpenProject = (project: ProjectMeta) => {
    setActiveProjectId(project.id);
    setTab('editor');
  };

  const handleQuickCreate = async (type: ProjectType) => {
    const fileMap: Record<ProjectType, string> = {
      html: 'app.html',
      php: 'app.php',
      python: 'main.py',
      empty: 'untitled.txt',
    };
    try {
      const targetFile = fileMap[type];
      const { project } = await api.createProject({
        name: targetFile,
        type,
        fileName: targetFile,
      });
      await refreshAll();
      setActiveProjectId(project.id);
      setTab('editor');
      notify(`Created "${project.entryFile}"`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create project');
    }
  };

  const handleStartServerFromEditor = async (projectId: string) => {
    try {
      const st = await api.startServer(projectId, serverState?.port || 8080);
      setServerState(st);
      logDebug({
        category: 'server',
        source: 'Local Server',
        message: `Started ${st.url} for project "${st.projectName}"`,
      });
      notify(`Server running at ${st.url}`);
      setTab('server');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to start PHP server');
    }
  };

  const handleOpenPreview = (projectId: string, relFile?: string) => {
    setActiveProjectId(projectId);
    setPreviewFile(relFile);
    setTab('preview');
  };

  const activeTitle =
    [...primaryNav, ...toolNav].find((n) => n.id === tab)?.label || 'CODE DEV';

  return (
    <div className="h-screen w-screen flex flex-col md:flex-row bg-[var(--cd-canvas)] text-[var(--cd-ink)] overflow-hidden">
      {/* Desktop Sidebar Rail */}
      <aside className="hidden md:flex w-[248px] shrink-0 flex-col bg-[var(--cd-surface)] border-r border-[var(--cd-border)] px-4 py-5 justify-between">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setTab('home')}
            className="pixel-press flex items-center gap-3 px-2.5 py-1 text-left cursor-pointer"
          >
            <CodeDevLogo className="w-9 h-9 shrink-0" elevated />
            <span className="text-[17px] font-bold tracking-tight text-[var(--cd-ink)] whitespace-nowrap">
              Code Dev
            </span>
          </button>

          <nav className="space-y-1">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`pixel-press w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-sm transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] font-semibold'
                      : 'text-[var(--cd-ink-muted)] font-medium hover:bg-[var(--cd-surface-alt)] hover:text-[var(--cd-ink)]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-[var(--cd-border)] space-y-1">
            <p className="px-4 pb-1.5 text-xs font-medium text-[var(--cd-ink-muted)]">Tools</p>
            {toolNav.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              const errorCount =
                item.id === 'debugger'
                  ? debugEntries.filter((e) => e.category === 'error').length
                  : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`pixel-press w-full flex items-center justify-between gap-2 px-4 py-2 rounded-full text-sm transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] font-semibold'
                      : 'text-[var(--cd-ink-muted)] font-medium hover:bg-[var(--cd-surface-alt)] hover:text-[var(--cd-ink)]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-[17px] h-[17px] shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {errorCount > 0 && (
                    <span className="text-xs font-mono text-red-600 dark:text-red-400 tabular-nums">
                      {errorCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-3 pt-4 border-t border-[var(--cd-border)] text-xs text-[var(--cd-ink-muted)] space-y-0.5">
          <p className="font-medium text-[var(--cd-ink)] truncate">
            {activeProject ? activeProject.name : 'No project selected'}
          </p>
          <p className="font-mono tabular-nums">
            {serverState?.running ? `127.0.0.1:${serverState.port}` : 'Offline workspace'}
          </p>
        </div>
      </aside>

      {/* Mobile Compact Top Bar */}
      <header className="md:hidden h-14 shrink-0 flex items-center justify-between px-4 bg-[var(--cd-surface)]/95 backdrop-blur-md border-b border-[var(--cd-border)]">
        <div className="flex items-center gap-3 min-w-0">
          <CodeDevLogo className="w-8 h-8 shrink-0" />
          <span className="text-[15px] font-bold tracking-tight truncate">{activeTitle}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab('preview')}
            title="Preview"
            className={`p-2 rounded-xl cursor-pointer ${
              tab === 'preview' ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]' : 'text-[var(--cd-ink-muted)]'
            }`}
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setTab('server')}
            title="Local Server"
            className={`p-2 rounded-xl cursor-pointer ${
              tab === 'server' ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]' : 'text-[var(--cd-ink-muted)]'
            }`}
          >
            <Server className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setTab('database')}
            title="phpMyAdmin SQL"
            className={`p-2 rounded-xl cursor-pointer ${
              tab === 'database' ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]' : 'text-[var(--cd-ink-muted)]'
            }`}
          >
            <Database className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setTab('debugger')}
            title="Debugger"
            className={`p-2 rounded-xl cursor-pointer ${
              tab === 'debugger' ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]' : 'text-[var(--cd-ink-muted)]'
            }`}
          >
            <Bug className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Active Workspace Screen */}
      <main className="flex-1 min-h-0 min-w-0 overflow-y-auto">
        {tab === 'home' && (
          <HomeView
            projects={projects}
            status={status}
            onQuickCreate={handleQuickCreate}
            onOpenProject={handleOpenProject}
            onNavigate={setTab}
          />
        )}
        {tab === 'projects' && (
          <ProjectsView
            projects={projects}
            activeProjectId={activeProjectId}
            onRefresh={refreshAll}
            onOpenProject={handleOpenProject}
            onNotify={notify}
          />
        )}
        {tab === 'editor' && (
          <EditorView
            project={activeProject}
            settings={settings}
            isDark={isDark}
            serverState={serverState}
            onStartServer={handleStartServerFromEditor}
            onOpenPreview={handleOpenPreview}
            onLogDebug={logDebug}
            onNotify={notify}
            onGoProjects={() => setTab('projects')}
          />
        )}
        {tab === 'preview' && (
          <PreviewView
            project={activeProject}
            initialFile={previewFile}
            serverState={serverState}
            onLogDebug={logDebug}
            onBackToEditor={() => setTab('editor')}
          />
        )}
        {tab === 'terminal' && (
          <TerminalView
            project={activeProject}
            onNotify={notify}
            onGoProjects={() => setTab('projects')}
          />
        )}
        {tab === 'server' && (
          <ServerManagerView
            projects={projects}
            activeProject={activeProject}
            serverState={serverState}
            onServerUpdate={setServerState}
            onOpenPreview={handleOpenPreview}
            onNotify={notify}
          />
        )}
        {tab === 'database' && (
          <DatabaseManagerView isDark={isDark} onNotify={notify} />
        )}
        {tab === 'debugger' && (
          <DebuggerView entries={debugEntries} onClear={() => setDebugEntries([])} />
        )}
        {tab === 'packages' && <PackagesView />}
        {tab === 'android' && <AndroidExportView isDark={isDark} onNotify={notify} />}
        {tab === 'settings' && (
          <SettingsView settings={settings} status={status} onChange={setSettings} />
        )}
      </main>

      {/* Mobile Material 3 Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden h-[72px] shrink-0 grid grid-cols-5 items-center bg-[var(--cd-surface)]/95 backdrop-blur-md border-t border-[var(--cd-border)] px-1"
      >
        {primaryNav.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className="pixel-press flex flex-col items-center justify-center gap-1 h-full cursor-pointer"
            >
              <span
                className={`px-5 py-1.5 rounded-full transition-colors ${
                  active
                    ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)]'
                    : 'text-[var(--cd-ink-muted)]'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" />
              </span>
              <span
                className={`text-[11px] whitespace-nowrap ${
                  active ? 'text-[var(--cd-ink)] font-semibold' : 'text-[var(--cd-ink-muted)] font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 px-4 py-2.5 rounded-2xl bg-[#181c24] dark:bg-[#e8edf5] text-white dark:text-[#181c24] text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
