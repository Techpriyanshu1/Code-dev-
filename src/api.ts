import type {
  DbSummary,
  DbTableInfo,
  ExecutionResult,
  FileEntry,
  LocalServerState,
  ProjectMeta,
  ProjectType,
  PythonPackageInfo,
  RuntimeStatusResponse,
  SqlExecutionResponse,
} from './types';

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getStatus: () => jsonRequest<RuntimeStatusResponse>('/api/status'),
  getProjects: () => jsonRequest<{ projects: ProjectMeta[] }>('/api/projects'),
  createProject: (opts: {
    name?: string;
    type?: ProjectType;
    description?: string;
    fileName?: string;
    files?: Record<string, string>;
    useTemplate?: boolean;
  }) =>
    jsonRequest<{ project: ProjectMeta }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),
  updateProject: (id: string, patch: { name?: string; description?: string; lastOpenedFile?: string }) =>
    jsonRequest<{ project: ProjectMeta }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  duplicateProject: (id: string) =>
    jsonRequest<{ project: ProjectMeta }>(`/api/projects/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    }),
  deleteProject: (id: string) =>
    jsonRequest<{ deleted: string }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  importProject: (name: string, files: Record<string, string>, type?: ProjectType) =>
    jsonRequest<{ project: ProjectMeta }>('/api/projects/import', {
      method: 'POST',
      body: JSON.stringify({ name, files, type }),
    }),
  listFiles: (projectId: string) =>
    jsonRequest<{ files: FileEntry[] }>(`/api/projects/${encodeURIComponent(projectId)}/files`),
  readFile: (projectId: string, filePath: string) =>
    jsonRequest<{ path: string; content: string; size: number; modifiedAt: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`
    ),
  saveFile: (projectId: string, filePath: string, content: string) =>
    jsonRequest<{ saved: boolean; path: string; size: number }>(
      `/api/projects/${encodeURIComponent(projectId)}/file`,
      {
        method: 'PUT',
        body: JSON.stringify({ path: filePath, content }),
      }
    ),
  createFolder: (projectId: string, folderPath: string) =>
    jsonRequest<{ created: string }>(`/api/projects/${encodeURIComponent(projectId)}/mkdir`, {
      method: 'POST',
      body: JSON.stringify({ path: folderPath }),
    }),
  renamePath: (projectId: string, oldPath: string, newPath: string) =>
    jsonRequest<{ oldPath: string; newPath: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/rename`,
      {
        method: 'POST',
        body: JSON.stringify({ oldPath, newPath }),
      }
    ),
  deletePath: (projectId: string, relPath: string) =>
    jsonRequest<{ deleted: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(relPath)}`,
      {
        method: 'DELETE',
      }
    ),
  searchProject: (projectId: string, q: string) =>
    jsonRequest<{ matches: Array<{ file: string; line: number; text: string }> }>(
      `/api/projects/${encodeURIComponent(projectId)}/search?q=${encodeURIComponent(q)}`
    ),
  runPython: (opts: {
    projectId: string;
    filePath?: string;
    code?: string;
    args?: string[];
    timeoutMs?: number;
    runId?: string;
  }) =>
    jsonRequest<ExecutionResult>('/api/run/python', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),
  stopPython: (runId?: string) =>
    jsonRequest<{ stopped: number }>('/api/run/python/stop', {
      method: 'POST',
      body: JSON.stringify({ runId }),
    }),
  runPhp: (opts: { projectId: string; filePath?: string; code?: string; timeoutMs?: number }) =>
    jsonRequest<ExecutionResult>('/api/run/php', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),
  execTerminal: (projectId: string, command: string, cwd: string) =>
    jsonRequest<{ stdout: string; stderr: string; cwd: string; clear?: boolean; exitCode: number }>(
      '/api/terminal/exec',
      {
        method: 'POST',
        body: JSON.stringify({ projectId, command, cwd }),
      }
    ),
  getServerStatus: () => jsonRequest<LocalServerState>('/api/server/status'),
  startServer: (projectId: string, port?: number) =>
    jsonRequest<LocalServerState>('/api/server/start', {
      method: 'POST',
      body: JSON.stringify({ projectId, port }),
    }),
  stopServer: () =>
    jsonRequest<LocalServerState>('/api/server/stop', {
      method: 'POST',
    }),
  restartServer: (projectId?: string, port?: number) =>
    jsonRequest<LocalServerState>('/api/server/restart', {
      method: 'POST',
      body: JSON.stringify({ projectId, port }),
    }),
  clearServerLogs: () =>
    jsonRequest<{ cleared: boolean }>('/api/server/logs/clear', {
      method: 'POST',
    }),
  getPythonPackages: () => jsonRequest<PythonPackageInfo>('/api/packages/python'),
  listDatabases: () =>
    jsonRequest<{ databases: DbSummary[]; sqliteVersion: string }>('/api/db'),
  createDatabase: (name: string) =>
    jsonRequest<{ created: string }>('/api/db', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  deleteDatabase: (name: string) =>
    jsonRequest<{ deleted: string }>(`/api/db/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  inspectDatabase: (name: string) =>
    jsonRequest<{ tables: DbTableInfo[]; sqliteVersion: string }>(
      `/api/db/${encodeURIComponent(name)}`
    ),
  runSqlQuery: (name: string, sql: string) =>
    jsonRequest<SqlExecutionResponse>(`/api/db/${encodeURIComponent(name)}/query`, {
      method: 'POST',
      body: JSON.stringify({ sql }),
    }),
  getTableRows: (name: string, table: string, limit = 100, offset = 0) =>
    jsonRequest<{
      columns: string[];
      rows: Array<Array<string | number | null>>;
      total: number;
    }>(
      `/api/db/${encodeURIComponent(name)}/tables/${encodeURIComponent(table)}/rows?limit=${limit}&offset=${offset}`
    ),
  insertTableRow: (
    name: string,
    table: string,
    values: Record<string, string | number | null>
  ) =>
    jsonRequest<{ rowid: number }>(
      `/api/db/${encodeURIComponent(name)}/tables/${encodeURIComponent(table)}/rows`,
      {
        method: 'POST',
        body: JSON.stringify({ values }),
      }
    ),
  deleteTableRow: (name: string, table: string, rowid: number) =>
    jsonRequest<{ deleted: boolean }>(
      `/api/db/${encodeURIComponent(name)}/tables/${encodeURIComponent(table)}/rows/${encodeURIComponent(String(rowid))}`,
      {
        method: 'DELETE',
      }
    ),
  createTable: (
    name: string,
    tableName: string,
    columns: Array<{
      name: string;
      type: string;
      primaryKey?: boolean;
      autoIncrement?: boolean;
      notNull?: boolean;
    }>
  ) =>
    jsonRequest<{ created: string }>(`/api/db/${encodeURIComponent(name)}/tables`, {
      method: 'POST',
      body: JSON.stringify({ tableName, columns }),
    }),
  dropTable: (name: string, table: string) =>
    jsonRequest<{ dropped: string }>(
      `/api/db/${encodeURIComponent(name)}/tables/${encodeURIComponent(table)}`,
      {
        method: 'DELETE',
      }
    ),
  importSql: (name: string, sql: string) =>
    jsonRequest<{ imported: boolean }>(`/api/db/${encodeURIComponent(name)}/import`, {
      method: 'POST',
      body: JSON.stringify({ sql }),
    }),
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}
