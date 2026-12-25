import {
  ArrowRight,
  Code2,
  FolderPlus,
  Globe,
  HardDrive,
  Play,
  Server,
  Smartphone,
  TerminalSquare,
} from 'lucide-react';
import type { NavTab, ProjectMeta, ProjectType, RuntimeStatusResponse } from '../types';
import { formatBytes, formatRelativeTime } from '../api';
import { CodeDevLogo } from './CodeDevLogo';

interface HomeViewProps {
  projects: ProjectMeta[];
  status: RuntimeStatusResponse | null;
  onQuickCreate: (type: ProjectType) => void;
  onOpenProject: (project: ProjectMeta) => void;
  onNavigate: (tab: NavTab) => void;
}

const typeLabel: Record<ProjectType, string> = {
  html: 'HTML · CSS · JS',
  php: 'PHP 8.3',
  python: 'Python 3',
  empty: 'Empty Workspace',
};

export function HomeView({
  projects,
  status,
  onQuickCreate,
  onOpenProject,
  onNavigate,
}: HomeViewProps) {
  const recentProjects = projects.slice(0, 6);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-10">
      {/* Hero Welcome */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[var(--cd-border)]">
        <div className="space-y-3 max-w-2xl">
          <div className="flex items-center gap-3">
            <CodeDevLogo className="w-10 h-10 shrink-0" />
            <span className="text-sm font-medium text-[var(--cd-ink-muted)]">
              Offline-first Android &amp; Mobile Coding IDE
            </span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--cd-ink)]" style={{ textWrap: 'balance' }}>
            Build and run real code right in your workspace.
          </h1>
          <p className="text-[15px] leading-relaxed text-[var(--cd-ink-muted)]">
            Write HTML, CSS, JavaScript, PHP 8.3, and Python 3 locally with an integrated editor,
            live preview WebView, interactive shell, loopback server, and exportable native Android Studio source.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('editor')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Open Editor
          </button>
          <button
            type="button"
            onClick={() => onNavigate('android')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-semibold text-[var(--cd-ink)] bg-[var(--cd-surface)] border border-[var(--cd-border)] hover:bg-[var(--cd-surface-alt)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            Android Studio ZIP
          </button>
        </div>
      </section>

      {/* Runtime & Storage Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-5 space-y-2">
          <p className="text-xs font-medium text-[var(--cd-ink-muted)]">Python Engine</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--cd-ink)]">
            {status ? (status.python.available ? `v${status.python.version}` : 'Unavailable') : '—'}
          </p>
          <p className="text-xs text-[var(--cd-ink-muted)]">
            {status?.python.available ? 'Ready · On-device CPython' : 'Checking runtime'}
          </p>
        </div>

        <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-5 space-y-2">
          <p className="text-xs font-medium text-[var(--cd-ink-muted)]">PHP Engine</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--cd-ink)]">
            {status ? (status.php.available ? `v${status.php.version}` : 'Unavailable') : '—'}
          </p>
          <p className="text-xs text-[var(--cd-ink-muted)]">
            {status?.php.available ? 'Ready · Instant & HTTP' : 'Checking runtime'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('server')}
          className="text-left rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] hover:bg-[var(--cd-surface-alt)] transition-colors p-5 space-y-2 cursor-pointer"
        >
          <p className="text-xs font-medium text-[var(--cd-ink-muted)]">Local Server</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--cd-ink)]">
            {status?.server.running ? `127.0.0.1:${status.server.port}` : 'Stopped'}
          </p>
          <p className="text-xs text-[var(--cd-ink-muted)]">
            {status?.server.running
              ? `${status.server.requestCount} requests served`
              : 'Tap to start loopback server'}
          </p>
        </button>

        <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--cd-ink-muted)]">
            <span>Workspace Storage</span>
            <HardDrive className="w-3.5 h-3.5" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--cd-ink)]">
            {status ? formatBytes(status.storage.usedBytes) : '—'}
          </p>
          <p className="text-xs text-[var(--cd-ink-muted)] tabular-nums">
            {projects.length} {projects.length === 1 ? 'project' : 'projects'} stored locally
          </p>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[var(--cd-ink)]">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'New HTML', desc: 'Web app', icon: Globe, action: () => onQuickCreate('html') },
            { label: 'New PHP', desc: 'Site + Instant', icon: Server, action: () => onQuickCreate('php') },
            { label: 'New Python', desc: 'Script + modules', icon: Code2, action: () => onQuickCreate('python') },
            { label: 'Empty Project', desc: 'Blank folder', icon: FolderPlus, action: () => onQuickCreate('empty') },
            { label: 'Open Terminal', desc: 'Workspace shell', icon: TerminalSquare, action: () => onNavigate('terminal') },
            { label: 'Android Project', desc: 'Kotlin Compose', icon: Smartphone, action: () => onNavigate('android') },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.action}
                className="flex flex-col items-start gap-2.5 p-4 rounded-2xl bg-[var(--cd-surface)] border border-[var(--cd-border)] hover:bg-[var(--cd-surface-alt)] transition-colors text-left min-h-[96px] cursor-pointer"
              >
                <Icon className="w-5 h-5 text-[var(--cd-accent)]" />
                <div>
                  <p className="text-sm font-semibold text-[var(--cd-ink)]">{item.label}</p>
                  <p className="text-xs text-[var(--cd-ink-muted)]">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[var(--cd-ink)]">Recent Projects</h2>
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--cd-accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            View all
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {recentProjects.length === 0 ? (
          <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-10 text-center space-y-3">
            <p className="text-base font-medium text-[var(--cd-ink)]">No projects yet</p>
            <p className="text-sm text-[var(--cd-ink-muted)]">
              Create your first HTML, PHP, or Python project using the quick actions above.
            </p>
          </div>
        ) : (
          <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] divide-y divide-[var(--cd-border)] overflow-hidden">
            {recentProjects.map((project) => (
              <button
                key={project.id}
                type="button"
                onClick={() => onOpenProject(project)}
                className="w-full flex items-center justify-between gap-4 px-5 py-4 hover:bg-[var(--cd-surface-alt)] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] flex items-center justify-center shrink-0 font-mono text-xs font-semibold">
                    {project.type.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--cd-ink)] truncate">
                      {project.name}
                    </p>
                    <p className="text-xs text-[var(--cd-ink-muted)] truncate">
                      {typeLabel[project.type]} · {project.lastOpenedFile || project.entryFile} ·{' '}
                      <span className="tabular-nums">{formatRelativeTime(project.updatedAt)}</span>
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--cd-ink-muted)] shrink-0" />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
