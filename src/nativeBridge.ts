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

interface AndroidBridge {
  invoke: (action: string, payloadJson: string) => string;
}

declare global {
  interface Window {
    CodeDevNative?: AndroidBridge;
  }
}

export function isNativeAndroid(): boolean {
  return typeof window !== 'undefined' && typeof window.CodeDevNative?.invoke === 'function';
}

function callNative<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      if (!window.CodeDevNative?.invoke) {
        return reject(new Error('Native Android bridge unavailable'));
      }
      const raw = window.CodeDevNative.invoke(action, JSON.stringify(payload));
      const parsed = JSON.parse(raw) as { ok: boolean; data?: T; error?: string };
      if (!parsed.ok) {
        return reject(new Error(parsed.error || `Native action '${action}' failed`));
      }
      resolve(parsed.data as T);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export const nativeApi = {
  getStatus: () => callNative<RuntimeStatusResponse>('status'),
  getProjects: () => callNative<{ projects: ProjectMeta[] }>('listProjects'),
  createProject: (opts: {
    name?: string;
    type?: ProjectType;
    description?: string;
    fileName?: string;
    files?: Record<string, string>;
    useTemplate?: boolean;
  }) => callNative<{ project: ProjectMeta }>('createProject', opts),
  updateProject: (id: string, patch: { name?: string; description?: string; lastOpenedFile?: string }) =>
    callNative<{ project: ProjectMeta }>('updateProject', { id, ...patch }),
  duplicateProject: (id: string) => callNative<{ project: ProjectMeta }>('duplicateProject', { id }),
  deleteProject: (id: string) => callNative<{ deleted: string }>('deleteProject', { id }),
  importProject: (name: string, files: Record<string, string>, type?: ProjectType) =>
    callNative<{ project: ProjectMeta }>('importProject', { name, files, type }),
  listFiles: (projectId: string) => callNative<{ files: FileEntry[] }>('listFiles', { projectId }),
  readFile: (projectId: string, filePath: string) =>
    callNative<{ path: string; content: string; size: number; modifiedAt: string }>('readFile', {
      projectId,
      path: filePath,
    }),
  saveFile: (projectId: string, filePath: string, content: string) =>
    callNative<{ saved: boolean; path: string; size: number }>('saveFile', {
      projectId,
      path: filePath,
      content,
    }),
  createFolder: (projectId: string, folderPath: string) =>
    callNative<{ created: string }>('createFolder', { projectId, path: folderPath }),
  renamePath: (projectId: string, oldPath: string, newPath: string) =>
    callNative<{ oldPath: string; newPath: string }>('renamePath', { projectId, oldPath, newPath }),
  deletePath: (projectId: string, relPath: string) =>
    callNative<{ deleted: string }>('deletePath', { projectId, path: relPath }),
  searchProject: (projectId: string, q: string) =>
    callNative<{ matches: Array<{ file: string; line: number; text: string }> }>('searchProject', {
      projectId,
      q,
    }),
  runPython: (opts: {
    projectId: string;
    filePath?: string;
    code?: string;
    args?: string[];
    timeoutMs?: number;
    runId?: string;
  }) => callNative<ExecutionResult>('runPython', opts),
  stopPython: () => Promise.resolve({ stopped: 0 }),
  runPhp: (opts: { projectId: string; filePath?: string; code?: string; timeoutMs?: number }) =>
    callNative<ExecutionResult>('runPhp', opts),
  execTerminal: (projectId: string, command: string, cwd: string) =>
    callNative<{ stdout: string; stderr: string; cwd: string; clear?: boolean; exitCode: number }>(
      'execTerminal',
      { projectId, command, cwd }
    ),
  getServerStatus: () => callNative<LocalServerState>('serverStatus'),
  startServer: (projectId: string, port?: number) =>
    callNative<LocalServerState>('startServer', { projectId, port }),
  stopServer: () => callNative<LocalServerState>('stopServer'),
  restartServer: (projectId?: string, port?: number) =>
    callNative<LocalServerState>('restartServer', { projectId, port }),
  clearServerLogs: () => callNative<{ cleared: boolean }>('clearServerLogs'),
  getPythonPackages: () => callNative<PythonPackageInfo>('pythonPackages'),
  listDatabases: () => callNative<{ databases: DbSummary[]; sqliteVersion: string }>('listDatabases'),
  createDatabase: (name: string) => callNative<{ created: string }>('createDatabase', { name }),
  deleteDatabase: (name: string) => callNative<{ deleted: string }>('deleteDatabase', { name }),
  inspectDatabase: (name: string) =>
    callNative<{ tables: DbTableInfo[]; sqliteVersion: string }>('inspectDatabase', { name }),
  runSqlQuery: (name: string, sql: string) =>
    callNative<SqlExecutionResponse>('runSqlQuery', { name, sql }),
  getTableRows: (name: string, table: string, limit = 100, offset = 0) =>
    callNative<{
      columns: string[];
      rows: Array<Array<string | number | null>>;
      total: number;
    }>('getTableRows', { name, table, limit, offset }),
  insertTableRow: (name: string, table: string, values: Record<string, string | number | null>) =>
    callNative<{ rowid: number }>('insertTableRow', { name, table, values }),
  deleteTableRow: (name: string, table: string, rowid: number) =>
    callNative<{ deleted: boolean }>('deleteTableRow', { name, table, rowid }),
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
  ) => callNative<{ created: string }>('createTable', { name, tableName, columns }),
  dropTable: (name: string, table: string) =>
    callNative<{ dropped: string }>('dropTable', { name, table }),
  importSql: (name: string, sql: string) => callNative<{ imported: boolean }>('importSql', { name, sql }),
  exportDatabaseSql: (name: string) =>
    callNative<{ sql: string; fileName: string }>('exportDatabaseSql', { name }),
  exportProjectFiles: (projectId: string) =>
    callNative<{ files: Record<string, string> }>('exportProjectFiles', { projectId }),
  buildPreviewHtml: (projectId: string, filePath?: string) =>
    callNative<{ html: string; file: string }>('buildPreviewHtml', { projectId, filePath }),
};
