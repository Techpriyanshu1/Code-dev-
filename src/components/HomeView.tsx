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
import { PWAInstallButton } from './PWAInstallButton';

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
  empty: 'Workspace',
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
    <div className="max-w-6xl mx-auto px-5 sm:px-10 py-8 sm:py-12 space-y-11">
      {/* Clean Pixel OS Hero */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-8 pb-9 border-b border-[var(--cd-border)]">
        <div className="flex items-start gap-5 max-w-2xl">
          <CodeDevLogo className="w-16 h-16 sm:w-[72px] sm:h-[72px] shrink-0" elevated />
          <div className="space-y-2.5 pt-0.5">
            <h1
              className="text-3xl sm:text-[40px] leading-[1.1] font-bold tracking-[-0.03em] text-[var(--cd-ink)]"
              style={{ textWrap: 'balance' }}
            >
              Code Dev
            </h1>
            <p className="text-[15px] leading-relaxed text-[var(--cd-ink-muted)] max-w-lg">
              Your complete offline-first development environment — HTML, CSS, JavaScript, PHP 8.3,
              and Python 3 with live preview, terminal, and localhost server.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('editor')}
            className="pixel-press inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Open Editor
          </button>
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => onNavigate('android')}
            className="pixel-press inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-semibold text-[var(--cd-ink)] bg-[var(--cd-surface)] border border-[var(--cd-border)] hover:bg-[var(--cd-surface-alt)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            Release Kit
          </button>
        </div>
      </section>

      {/* Calm Pixel Status Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="pixel-card rounded-[28px] p-6 space-y-1.5">
          <p className="text-xs font-medium text-[var(--cd-ink-muted)]">Python Engine</p>
          <p className="text-2xl font-bold font-mono tabular-nums tracking-tight text-[var(--cd-ink)]">
            {status ? (status.python.available ? status.python.version : 'Offline') : '—'}
          </p>
          <p className="text-xs text-[var(--cd-ink-muted)]">
            {status?.python.available ? 'Ready · Local runtime' : 'Checking runtime'}
          </p>
        </div>

        <div className="pixel-card rounded-[28px] p-6 space-y-1.5">
          <p className="text-xs font-medium text-[var(--cd-ink-muted)]">PHP Engine</p>
          <p className="text-2xl font-bold font-mono tabular-nums tracking-tight text-[var(--cd-ink)]">
            {status ? (status.php.available ? status.php.version : 'Offline') : '—'}
          </p>
          <p className="text-xs text-[var(--cd-ink-muted)]">
            {status?.php.available ? 'Instant & Localhost' : 'Checking runtime'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('server')}
          className="pixel-card pixel-press text-left rounded-[28px] p-6 space-y-1.5 hover:bg-[var(--cd-surface-alt)] cursor-pointer"
        >
          <p className="text-xs font-medium text-[var(--cd-ink-muted)]">Local Server</p>
          <p className="text-2xl font-bold font-mono tabular-nums tracking-tight text-[var(--cd-ink)]">
            {status?.server.running ? `:${status.server.port}` : 'Stopped'}
          </p>
          <p className="text-xs text-[var(--cd-ink-muted)]">
            {status?.server.running
              ? `127.0.0.1 · ${status.server.requestCount} req`
              : 'Tap to configure'}
          </p>
        </button>

        <div className="pixel-card rounded-[28px] p-6 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--cd-ink-muted)]">
            <span>Storage</span>
            <HardDrive className="w-3.5 h-3.5 opacity-70" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums tracking-tight text-[var(--cd-ink)]">
            {status ? formatBytes(status.storage.usedBytes) : '—'}
          </p>
          <p className="text-xs text-[var(--cd-ink-muted)] tabular-nums">
            {projects.length} {projects.length === 1 ? 'project' : 'projects'}
          </p>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="space-y-4">
        <h2 className="text-[17px] font-semibold tracking-tight text-[var(--cd-ink)]">
          Quick Create
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {[
            { label: 'HTML Site', desc: 'Web & JS', icon: Globe, action: () => onQuickCreate('html') },
            { label: 'PHP App', desc: 'Server & CLI', icon: Server, action: () => onQuickCreate('php') },
            { label: 'Python', desc: 'Scripts', icon: Code2, action: () => onQuickCreate('python') },
            { label: 'Empty', desc: 'Blank folder', icon: FolderPlus, action: () => onQuickCreate('empty') },
            { label: 'Terminal', desc: 'Shell', icon: TerminalSquare, action: () => onNavigate('terminal') },
            { label: 'Release Kit', desc: 'APK & Notes', icon: Smartphone, action: () => onNavigate('android') },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.action}
                className="pixel-card pixel-press flex flex-col items-start gap-3 p-5 rounded-[24px] hover:bg-[var(--cd-surface-alt)] text-left cursor-pointer"
              >
                <span className="w-9 h-9 rounded-2xl bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[var(--cd-ink)]">{item.label}</p>
                  <p className="text-xs text-[var(--cd-ink-muted)] mt-0.5">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold tracking-tight text-[var(--cd-ink)]">
            Recent Projects
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="inline-flex items-center gap-1 text-sm font-medium text-[var(--cd-accent)] hover:opacity-80 whitespace-nowrap shrink-0 cursor-pointer"
          >
            All projects
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {recentProjects.length === 0 ? (
          <div className="pixel-card rounded-[28px] p-12 text-center space-y-2">
            <p className="text-base font-medium text-[var(--cd-ink)]">No projects yet</p>
            <p className="text-sm text-[var(--cd-ink-muted)]">
              Create your first workspace from the options above.
            </p>
          </div>
        ) : (
          <div className="pixel-card rounded-[28px] divide-y divide-[var(--cd-border)] overflow-hidden">
            {recentProjects.map((project) => (
              <button
                key={project.id}
                type="button"
                onClick={() => onOpenProject(project)}
                className="w-full flex items-center justify-between gap-4 px-6 py-4 hover:bg-[var(--cd-surface-alt)] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] flex items-center justify-center shrink-0 font-mono text-[11px] font-semibold">
                    {project.type.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--cd-ink)] truncate">
                      {project.name}
                    </p>
                    <p className="text-xs text-[var(--cd-ink-muted)] truncate mt-0.5">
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
