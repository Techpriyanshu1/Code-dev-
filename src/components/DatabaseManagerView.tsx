import { useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  Play,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DbSummary, DbTableInfo, SqlExecutionResponse } from '../types';
import { api, formatBytes } from '../api';
import { isNativeAndroid, nativeApi } from '../nativeBridge';
import { CodeMirrorEditor } from './CodeMirrorEditor';

interface DatabaseManagerViewProps {
  isDark: boolean;
  onNotify: (msg: string) => void;
}

type DbTab = 'browse' | 'structure' | 'sql' | 'create-table';

interface ColumnDraft {
  name: string;
  type: 'INTEGER' | 'TEXT' | 'REAL' | 'BLOB' | 'NUMERIC';
  primaryKey: boolean;
  autoIncrement: boolean;
  notNull: boolean;
}

export function DatabaseManagerView({ isDark, onNotify }: DatabaseManagerViewProps) {
  const [databases, setDatabases] = useState<DbSummary[]>([]);
  const [sqliteVersion, setSqliteVersion] = useState('3.40.1');
  const [activeDb, setActiveDb] = useState<string | null>(null);
  const [tables, setTables] = useState<DbTableInfo[]>([]);
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [tab, setTab] = useState<DbTab>('browse');

  const [newDbName, setNewDbName] = useState('');
  const [showNewDb, setShowNewDb] = useState(false);
  const [confirmDropDb, setConfirmDropDb] = useState<string | null>(null);
  const [confirmDropTable, setConfirmDropTable] = useState<string | null>(null);

  const [rowCols, setRowCols] = useState<string[]>([]);
  const [rows, setRows] = useState<Array<Array<string | number | null>>>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [insertDraft, setInsertDraft] = useState<Record<string, string>>({});
  const [showInsert, setShowInsert] = useState(false);

  const [sqlText, setSqlText] = useState(
    'SELECT * FROM users LIMIT 25;\n'
  );
  const [sqlResult, setSqlResult] = useState<SqlExecutionResponse | null>(null);
  const [runningSql, setRunningSql] = useState(false);

  const [newTableName, setNewTableName] = useState('');
  const [newCols, setNewCols] = useState<ColumnDraft[]>([
    { name: 'id', type: 'INTEGER', primaryKey: true, autoIncrement: true, notNull: true },
    { name: 'title', type: 'TEXT', primaryKey: false, autoIncrement: false, notNull: true },
  ]);

  const importRef = useRef<HTMLInputElement | null>(null);

  const loadDbList = async (selectName?: string) => {
    try {
      const res = await api.listDatabases();
      setDatabases(res.databases);
      setSqliteVersion(res.sqliteVersion);
      const next = selectName || activeDb || res.databases[0]?.name || null;
      if (next && res.databases.some((d) => d.name === next)) {
        setActiveDb(next);
      } else {
        setActiveDb(res.databases[0]?.name || null);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load databases');
    }
  };

  const loadDbDetails = async (dbName: string, keepTable?: string | null) => {
    try {
      const res = await api.inspectDatabase(dbName);
      setTables(res.tables);
      const target =
        keepTable && res.tables.some((t) => t.name === keepTable)
          ? keepTable
          : res.tables[0]?.name || null;
      setActiveTable(target);
      if (target) {
        await loadRows(dbName, target);
      } else {
        setRowCols([]);
        setRows([]);
        setTotalRows(0);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to inspect database');
    }
  };

  const loadRows = async (dbName: string, tableName: string) => {
    try {
      const res = await api.getTableRows(dbName, tableName, 100, 0);
      setRowCols(res.columns);
      setRows(res.rows);
      setTotalRows(res.total);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to read rows');
    }
  };

  useEffect(() => {
    loadDbList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeDb) {
      loadDbDetails(activeDb);
    } else {
      setTables([]);
      setActiveTable(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDb]);

  const activeTableInfo = tables.find((t) => t.name === activeTable) || null;

  const handleCreateDb = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newDbName.trim();
    if (!cleaned) return;
    try {
      await api.createDatabase(cleaned);
      setNewDbName('');
      setShowNewDb(false);
      await loadDbList(cleaned);
      onNotify(`Created database "${cleaned}"`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create database failed');
    }
  };

  const handleDropDb = async (name: string) => {
    try {
      await api.deleteDatabase(name);
      setConfirmDropDb(null);
      await loadDbList();
      onNotify(`Deleted database "${name}"`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleRunSql = async () => {
    if (!activeDb || !sqlText.trim()) return;
    setRunningSql(true);
    try {
      const res = await api.runSqlQuery(activeDb, sqlText);
      setSqlResult(res);
      if (res.ok) {
        onNotify(res.message);
        await loadDbDetails(activeDb, activeTable);
        await loadDbList(activeDb);
      } else if (res.error) {
        onNotify(res.error);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SQL query failed');
    } finally {
      setRunningSql(false);
    }
  };

  const handleInsertRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDb || !activeTable) return;
    try {
      const cleanValues: Record<string, string | number | null> = {};
      for (const col of activeTableInfo?.columns || []) {
        if (col.pk && col.type.toUpperCase() === 'INTEGER' && !insertDraft[col.name]) {
          continue; // let AUTOINCREMENT assign
        }
        cleanValues[col.name] = insertDraft[col.name] ?? '';
      }
      await api.insertTableRow(activeDb, activeTable, cleanValues);
      setInsertDraft({});
      setShowInsert(false);
      await loadDbDetails(activeDb, activeTable);
      onNotify(`Inserted row into ${activeTable}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Insert failed');
    }
  };

  const handleDeleteRow = async (rowid: number) => {
    if (!activeDb || !activeTable) return;
    try {
      await api.deleteTableRow(activeDb, activeTable, rowid);
      await loadDbDetails(activeDb, activeTable);
      onNotify('Row deleted');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete row failed');
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDb || !newTableName.trim()) return;
    try {
      await api.createTable(activeDb, newTableName.trim(), newCols);
      const createdName = newTableName.trim();
      setNewTableName('');
      await loadDbDetails(activeDb, createdName);
      await loadDbList(activeDb);
      setTab('structure');
      onNotify(`Created table "${createdName}"`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create table failed');
    }
  };

  const handleDropTable = async (tableName: string) => {
    if (!activeDb) return;
    try {
      await api.dropTable(activeDb, tableName);
      setConfirmDropTable(null);
      await loadDbDetails(activeDb);
      await loadDbList(activeDb);
      onNotify(`Dropped table "${tableName}"`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Drop table failed');
    }
  };

  const handleImportSqlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeDb) return;
    try {
      const content = await file.text();
      await api.importSql(activeDb, content);
      await loadDbDetails(activeDb);
      await loadDbList(activeDb);
      onNotify(`Imported ${file.name}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SQL import failed');
    } finally {
      if (importRef.current) importRef.current.value = '';
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden p-4 sm:p-6 gap-4 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--cd-ink)]">
            phpMyAdmin SQL Manager
          </h1>
          <p className="text-xs sm:text-sm text-[var(--cd-ink-muted)]">
            Local SQLite {sqliteVersion} databases · Browse tables, edit rows, run SQL, import &amp; export dumps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={importRef}
            type="file"
            accept=".sql,text/sql,text/plain"
            className="hidden"
            onChange={handleImportSqlFile}
          />
          {activeDb && (
            <>
              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="pixel-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import SQL
              </button>
              {isNativeAndroid() ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const { sql, fileName } = await nativeApi.exportDatabaseSql(activeDb);
                      const blob = new Blob([sql], { type: 'application/sql' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = fileName;
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 1500);
                      onNotify(`Exported ${fileName}`);
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Export failed');
                    }
                  }}
                  className="pixel-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export SQL
                </button>
              ) : (
                <a
                  href={`/api/db/${encodeURIComponent(activeDb)}/export`}
                  download={`${activeDb}.sql`}
                  className="pixel-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--cd-surface)] border border-[var(--cd-border)] text-[var(--cd-ink)]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export SQL
                </a>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => setShowNewDb((v) => !v)}
            className="pixel-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Database
          </button>
        </div>
      </div>

      {showNewDb && (
        <form
          onSubmit={handleCreateDb}
          className="pixel-card rounded-2xl p-4 flex flex-wrap items-center gap-3 shrink-0"
        >
          <input
            autoFocus
            type="text"
            value={newDbName}
            onChange={(e) => setNewDbName(e.target.value)}
            placeholder="Database name (e.g. shop_db)"
            className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm font-mono text-[var(--cd-ink)]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-full text-xs font-semibold text-white bg-[var(--cd-accent)] cursor-pointer"
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setShowNewDb(false)}
            className="px-3 py-2 text-xs text-[var(--cd-ink-muted)] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Main phpMyAdmin Split Shell */}
      <div className="pixel-card flex-1 min-h-0 flex flex-col md:flex-row rounded-[28px] overflow-hidden">
        {/* Left Navigation Tree: Databases & Tables */}
        <aside className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[var(--cd-border)] overflow-y-auto max-h-52 md:max-h-none p-3 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between px-2 pb-1">
              <span className="text-xs font-semibold text-[var(--cd-ink-muted)]">Databases</span>
              <button
                type="button"
                onClick={() => loadDbList()}
                title="Refresh databases"
                className="p-1 rounded text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
            {databases.map((db) => {
              const selected = db.name === activeDb;
              return (
                <div key={db.name} className="space-y-1">
                  <div
                    className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                      selected
                        ? 'bg-[var(--cd-accent-soft)] text-[var(--cd-accent-ink)] font-semibold'
                        : 'text-[var(--cd-ink)] hover:bg-[var(--cd-surface-alt)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveDb(db.name)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono truncate">{db.name}</span>
                    </button>
                    {confirmDropDb === db.name ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDropDb(db.name)}
                          className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          Drop
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDropDb(null)}
                          className="text-[10px] text-[var(--cd-ink-muted)] cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        title="Delete database"
                        onClick={() => setConfirmDropDb(db.name)}
                        className="p-1 opacity-60 hover:opacity-100 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  {selected && (
                    <div className="pl-5 space-y-0.5">
                      <p className="text-[10px] text-[var(--cd-ink-muted)] tabular-nums px-2 py-0.5">
                        {db.tableCount} tables · {formatBytes(db.sizeBytes)}
                      </p>
                      {tables.map((t) => (
                        <button
                          key={t.name}
                          type="button"
                          onClick={() => {
                            setActiveTable(t.name);
                            loadRows(db.name, t.name);
                            setTab('browse');
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-xs cursor-pointer ${
                            activeTable === t.name
                              ? 'bg-[var(--cd-surface-alt)] text-[var(--cd-ink)] font-semibold'
                              : 'text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <Table2 className="w-3 h-3 shrink-0" />
                            <span className="font-mono truncate">{t.name}</span>
                          </span>
                          <span className="font-mono text-[10px] tabular-nums">{t.rowCount}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setTab('create-table')}
                        className="w-full flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium text-[var(--cd-accent)] hover:bg-[var(--cd-surface-alt)] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        New table
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Panel: Browse / Structure / SQL / Create Table */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Sub-navigation tabs */}
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--cd-border)] bg-[var(--cd-surface-alt)] overflow-x-auto shrink-0">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'browse', label: 'Browse' },
                  { id: 'structure', label: 'Structure' },
                  { id: 'sql', label: 'SQL Query' },
                  { id: 'create-table', label: 'Create Table' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === item.id
                      ? 'bg-[var(--cd-surface)] text-[var(--cd-ink)] shadow-sm'
                      : 'text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {activeTable && (tab === 'browse' || tab === 'structure') && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowInsert((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--cd-accent)] text-white cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Insert Row
                </button>
                {confirmDropTable === activeTable ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDropTable(activeTable)}
                      className="px-2.5 py-1 rounded-full bg-red-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirm Drop
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDropTable(null)}
                      className="px-2 py-1 text-xs text-[var(--cd-ink-muted)] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDropTable(activeTable)}
                    className="px-2.5 py-1 rounded-full text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    Drop Table
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-auto p-4">
            {!activeDb ? (
              <p className="text-sm text-[var(--cd-ink-muted)]">Select or create a database to begin.</p>
            ) : tab === 'browse' ? (
              <div className="space-y-4">
                {showInsert && activeTableInfo && (
                  <form
                    onSubmit={handleInsertRow}
                    className="rounded-2xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-[var(--cd-ink)]">
                      Insert into <span className="font-mono">{activeTableInfo.name}</span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {activeTableInfo.columns.map((col) => (
                        <label key={col.name} className="space-y-1">
                          <span className="text-[11px] font-mono text-[var(--cd-ink-muted)]">
                            {col.name} ({col.type})
                            {col.pk ? ' · PK' : ''}
                          </span>
                          <input
                            type="text"
                            value={insertDraft[col.name] || ''}
                            onChange={(e) =>
                              setInsertDraft((prev) => ({ ...prev, [col.name]: e.target.value }))
                            }
                            placeholder={col.pk && col.type === 'INTEGER' ? 'auto' : 'value'}
                            className="w-full px-3 py-1.5 rounded-xl bg-[var(--cd-surface)] border border-[var(--cd-border)] text-xs font-mono text-[var(--cd-ink)]"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowInsert(false)}
                        className="px-3 py-1.5 text-xs text-[var(--cd-ink-muted)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-full bg-[var(--cd-accent)] text-white text-xs font-semibold cursor-pointer"
                      >
                        Save Row
                      </button>
                    </div>
                  </form>
                )}

                {!activeTable ? (
                  <p className="text-sm text-[var(--cd-ink-muted)]">
                    No tables in this database yet. Click <strong>Create Table</strong> or run SQL.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-[var(--cd-ink-muted)] tabular-nums">
                      Table <span className="font-mono text-[var(--cd-ink)]">{activeTable}</span> · {totalRows} row(s)
                    </p>
                    <div className="rounded-2xl border border-[var(--cd-border)] overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[var(--cd-surface-alt)] text-[var(--cd-ink-muted)]">
                          <tr>
                            {rowCols.slice(1).map((col) => (
                              <th key={col} className="px-3 py-2 font-mono font-semibold border-b border-[var(--cd-border)] whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                            <th className="px-3 py-2 font-semibold border-b border-[var(--cd-border)] text-right">
                              Action
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--cd-border)]">
                          {rows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={Math.max(rowCols.length, 2)}
                                className="px-4 py-6 text-center text-[var(--cd-ink-muted)]"
                              >
                                Table is empty. Click <strong>Insert Row</strong> to add data.
                              </td>
                            </tr>
                          ) : (
                            rows.map((r) => {
                              const rowid = Number(r[0]);
                              return (
                                <tr key={rowid} className="hover:bg-[var(--cd-surface-alt)]/50">
                                  {r.slice(1).map((cell, ci) => (
                                    <td
                                      key={ci}
                                      className="px-3 py-2 font-mono text-[var(--cd-ink)] max-w-[260px] truncate"
                                    >
                                      {cell === null ? (
                                        <span className="text-[var(--cd-ink-muted)] italic">NULL</span>
                                      ) : (
                                        String(cell)
                                      )}
                                    </td>
                                  ))}
                                  <td className="px-3 py-2 text-right">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRow(rowid)}
                                      className="text-red-600 dark:text-red-400 hover:underline text-[11px] font-medium cursor-pointer"
                                    >
                                      Delete
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            ) : tab === 'structure' ? (
              !activeTableInfo ? (
                <p className="text-sm text-[var(--cd-ink-muted)]">Select a table to inspect columns.</p>
              ) : (
                <div className="rounded-2xl border border-[var(--cd-border)] overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[var(--cd-surface-alt)] text-[var(--cd-ink-muted)]">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold border-b border-[var(--cd-border)]">Column</th>
                        <th className="px-4 py-2.5 font-semibold border-b border-[var(--cd-border)]">Type</th>
                        <th className="px-4 py-2.5 font-semibold border-b border-[var(--cd-border)]">Null</th>
                        <th className="px-4 py-2.5 font-semibold border-b border-[var(--cd-border)]">Default</th>
                        <th className="px-4 py-2.5 font-semibold border-b border-[var(--cd-border)]">Key</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cd-border)] font-mono">
                      {activeTableInfo.columns.map((col) => (
                        <tr key={col.cid}>
                          <td className="px-4 py-2.5 text-[var(--cd-ink)] font-semibold">{col.name}</td>
                          <td className="px-4 py-2.5 text-[var(--cd-accent)]">{col.type}</td>
                          <td className="px-4 py-2.5 text-[var(--cd-ink-muted)]">{col.notnull ? 'NO' : 'YES'}</td>
                          <td className="px-4 py-2.5 text-[var(--cd-ink-muted)]">{col.dflt_value ?? '—'}</td>
                          <td className="px-4 py-2.5 text-[var(--cd-ink)]">{col.pk ? 'PRIMARY' : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : tab === 'sql' ? (
              <div className="space-y-4 flex flex-col h-full min-h-[340px]">
                <div className="h-44 rounded-2xl border border-[var(--cd-border)] bg-[var(--cd-canvas)] overflow-hidden">
                  <CodeMirrorEditor
                    value={sqlText}
                    filePath="query.sql"
                    isDark={isDark}
                    fontSize={13}
                    tabSize={2}
                    showLineNumbers
                    wordWrap
                    onChange={setSqlText}
                    onRun={handleRunSql}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: 'SELECT *', q: `SELECT * FROM ${activeTable || 'users'} LIMIT 50;` },
                      { label: 'COUNT', q: `SELECT COUNT(*) AS total FROM ${activeTable || 'users'};` },
                      { label: 'Tables', q: `SELECT name, sql FROM sqlite_master WHERE type='table';` },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setSqlText(preset.q)}
                        className="px-3 py-1 rounded-full text-[11px] font-mono bg-[var(--cd-surface-alt)] text-[var(--cd-ink-muted)] hover:text-[var(--cd-ink)] cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={runningSql}
                    onClick={handleRunSql}
                    className="pixel-press inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] disabled:opacity-50 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    {runningSql ? 'Executing…' : 'Execute SQL'}
                  </button>
                </div>

                {sqlResult && (
                  <div className="space-y-2 flex-1 min-h-0">
                    <p
                      className={`text-xs font-mono ${
                        sqlResult.ok
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {sqlResult.ok ? sqlResult.message : sqlResult.error} · {sqlResult.durationMs}ms
                    </p>
                    {sqlResult.ok && sqlResult.columns.length > 0 && (
                      <div className="rounded-2xl border border-[var(--cd-border)] overflow-x-auto max-h-64">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-[var(--cd-surface-alt)] text-[var(--cd-ink-muted)] sticky top-0">
                            <tr>
                              {sqlResult.columns.map((c) => (
                                <th key={c} className="px-3 py-2 font-mono font-semibold border-b border-[var(--cd-border)] whitespace-nowrap">
                                  {c}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--cd-border)] font-mono">
                            {sqlResult.rows.map((r, ri) => (
                              <tr key={ri}>
                                {r.map((cell, ci) => (
                                  <td key={ci} className="px-3 py-2 text-[var(--cd-ink)] whitespace-nowrap">
                                    {cell === null ? (
                                      <span className="text-[var(--cd-ink-muted)] italic">NULL</span>
                                    ) : (
                                      String(cell)
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleCreateTable} className="space-y-4 max-w-3xl">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--cd-ink-muted)]">Table Name</span>
                  <input
                    autoFocus
                    type="text"
                    value={newTableName}
                    onChange={(e) => setNewTableName(e.target.value)}
                    placeholder="e.g. products"
                    className="w-full max-w-xs px-3.5 py-2 rounded-xl bg-[var(--cd-canvas)] border border-[var(--cd-border)] text-sm font-mono text-[var(--cd-ink)]"
                  />
                </label>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--cd-ink-muted)]">Columns</span>
                    <button
                      type="button"
                      onClick={() =>
                        setNewCols((prev) => [
                          ...prev,
                          { name: '', type: 'TEXT', primaryKey: false, autoIncrement: false, notNull: false },
                        ])
                      }
                      className="text-xs font-semibold text-[var(--cd-accent)] cursor-pointer"
                    >
                      + Add Column
                    </button>
                  </div>
                  {newCols.map((col, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-2xl bg-[var(--cd-canvas)] border border-[var(--cd-border)]"
                    >
                      <input
                        type="text"
                        value={col.name}
                        onChange={(e) =>
                          setNewCols((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                          )
                        }
                        placeholder="column_name"
                        className="col-span-5 sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-[var(--cd-surface)] border border-[var(--cd-border)] text-xs font-mono text-[var(--cd-ink)]"
                      />
                      <select
                        value={col.type}
                        onChange={(e) =>
                          setNewCols((prev) =>
                            prev.map((c, i) =>
                              i === idx
                                ? { ...c, type: e.target.value as ColumnDraft['type'] }
                                : c
                            )
                          )
                        }
                        className="col-span-4 sm:col-span-3 px-2 py-1.5 rounded-lg bg-[var(--cd-surface)] border border-[var(--cd-border)] text-xs font-mono text-[var(--cd-ink)]"
                      >
                        <option value="INTEGER">INTEGER</option>
                        <option value="TEXT">TEXT</option>
                        <option value="REAL">REAL</option>
                        <option value="NUMERIC">NUMERIC</option>
                        <option value="BLOB">BLOB</option>
                      </select>
                      <label className="col-span-3 sm:col-span-2 flex items-center gap-1 text-[11px] text-[var(--cd-ink-muted)]">
                        <input
                          type="checkbox"
                          checked={col.primaryKey}
                          onChange={(e) =>
                            setNewCols((prev) =>
                              prev.map((c, i) =>
                                i === idx ? { ...c, primaryKey: e.target.checked } : c
                              )
                            )
                          }
                          className="accent-[var(--cd-accent)]"
                        />
                        PK
                      </label>
                      <label className="col-span-6 sm:col-span-2 flex items-center gap-1 text-[11px] text-[var(--cd-ink-muted)]">
                        <input
                          type="checkbox"
                          checked={col.notNull}
                          onChange={(e) =>
                            setNewCols((prev) =>
                              prev.map((c, i) =>
                                i === idx ? { ...c, notNull: e.target.checked } : c
                              )
                            )
                          }
                          className="accent-[var(--cd-accent)]"
                        />
                        Not Null
                      </label>
                      <div className="col-span-6 sm:col-span-1 text-right">
                        {newCols.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setNewCols((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-[var(--cd-ink-muted)] hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="submit"
                  className="pixel-press px-5 py-2.5 rounded-full text-sm font-semibold text-white bg-[var(--cd-accent)] hover:bg-[var(--cd-accent-hover)] cursor-pointer"
                >
                  Create Table
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
