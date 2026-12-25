import { useEffect, useState } from 'react';
import { Package, Search } from 'lucide-react';
import type { PythonPackageInfo } from '../types';
import { api } from '../api';

export function PackagesView() {
  const [info, setInfo] = useState<PythonPackageInfo | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getPythonPackages()
      .then(setInfo)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filteredStdlib = (info?.stdlibModules || []).filter((m) =>
    m.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--cd-ink)]">
          Package Manager
        </h1>
        <p className="text-sm text-[var(--cd-ink-muted)]">
          Verified offline modules and honest compatibility notes for Python and PHP runtimes.
        </p>
      </div>

      {/* Honest Runtime Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-6 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-ink)]">
            <Package className="w-4 h-4 text-[var(--cd-accent)]" />
            Python {info?.pythonVersion || '3.11'}
          </div>
          <p className="text-sm text-[var(--cd-ink-muted)] leading-relaxed">
            {info?.stdlibModules.length || 0} standard library modules are built in and work fully
            offline. <code>pip</code> is not bundled in this sandbox container; in the native Android
            Studio build, Chaquopy 17.2.0 supports verified wheels via <code>pip &#123; install(...) &#125;</code>.
          </p>
        </div>

        <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-6 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-ink)]">
            <Package className="w-4 h-4 text-[var(--cd-accent)]" />
            PHP 8.3 &amp; Composer
          </div>
          <p className="text-sm text-[var(--cd-ink-muted)] leading-relaxed">
            PHP runs via the embedded WebAssembly runtime with built-in extensions (JSON, DateTime,
            Sessions, PCRE, SPL). Composer CLI requires external package registries and is not
            executed automatically offline.
          </p>
        </div>
      </div>

      {/* Installed Third-Party Distributions */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[var(--cd-ink)]">Installed Third-Party Packages</h2>
        <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-5">
          {loading ? (
            <p className="text-sm text-[var(--cd-ink-muted)]">Scanning Python environment…</p>
          ) : info && info.installedPackages.length > 0 ? (
            <div className="divide-y divide-[var(--cd-border)]">
              {info.installedPackages.map((pkg) => (
                <div key={pkg.name} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-mono text-[var(--cd-ink)]">{pkg.name}</span>
                  <span className="font-mono text-xs text-[var(--cd-ink-muted)] tabular-nums">
                    v{pkg.version}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--cd-ink-muted)]">
              No extra pip distributions installed. All {info?.stdlibModules.length || 0} Python standard library modules are ready offline.
            </p>
          )}
        </div>
      </section>

      {/* Bundled Python Standard Library Browser */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[var(--cd-ink)]">
            Bundled Python Standard Library ({filteredStdlib.length})
          </h2>
          <div className="relative max-w-xs w-full">
            <Search className="w-4 h-4 text-[var(--cd-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search modules (e.g. json, math)..."
              className="w-full pl-9 pr-3 py-2 rounded-2xl bg-[var(--cd-surface)] border border-[var(--cd-border)] text-xs text-[var(--cd-ink)]"
            />
          </div>
        </div>

        <div className="rounded-3xl bg-[var(--cd-surface)] border border-[var(--cd-border)] p-5 max-h-80 overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
            {filteredStdlib.map((mod) => (
              <span
                key={mod}
                className="text-xs font-mono text-[var(--cd-ink)] px-2 py-1 rounded-lg bg-[var(--cd-canvas)] truncate"
              >
                {mod}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
