export type ProjectType = 'html' | 'php' | 'python' | 'empty';

export type NavTab =
  | 'home'
  | 'projects'
  | 'editor'
  | 'terminal'
  | 'settings'
  | 'preview'
  | 'server'
  | 'database'
  | 'debugger'
  | 'packages'
  | 'android';

export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentPreset = 'cobalt' | 'sage' | 'terracotta' | 'iris';

export interface ProjectMeta {
  id: string;
  name: string;
  type: ProjectType;
  description: string;
  createdAt: string;
  updatedAt: string;
  entryFile: string;
  lastOpenedFile?: string;
  sizeBytes?: number;
}

export interface FileEntry {
  path: string;
  name: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
}

export interface ServerLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'request' | 'error';
  message: string;
  method?: string;
  path?: string;
  statusCode?: number;
  durationMs?: number;
}

export interface LocalServerState {
  running: boolean;
  projectId: string | null;
  projectName: string | null;
  host: '127.0.0.1';
  port: number;
  url: string | null;
  startedAt: string | null;
  requestCount: number;
  errorCount: number;
  logs: ServerLogEntry[];
  lastError: string | null;
}

export interface RuntimeStatusResponse {
  python: {
    available: boolean;
    version: string;
    engine: string;
  };
  php: {
    available: boolean;
    version: string;
    engine: string;
  };
  terminal: {
    available: boolean;
    mode: string;
  };
  server: LocalServerState;
  storage: {
    workspacePath: string;
    usedBytes: number;
    projectCount: number;
  };
}

export interface ExecutionResult {
  engine: 'python' | 'php';
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
  cancelled: boolean;
  runId?: string;
}

export interface DebugEntry {
  id: string;
  timestamp: string;
  category: 'error' | 'warning' | 'output' | 'server';
  source: string;
  message: string;
  file?: string;
  line?: number;
  suggestion?: string;
}

export interface EditorSettings {
  fontSize: number;
  tabSize: number;
  lineNumbers: boolean;
  wordWrap: boolean;
  autosave: boolean;
  themeMode: ThemeMode;
  accentPreset: AccentPreset;
  executionTimeoutSec: number;
}

export interface PythonPackageInfo {
  pythonVersion: string;
  pipAvailable: boolean;
  stdlibModules: string[];
  installedPackages: Array<{ name: string; version: string }>;
}

export interface TerminalEntry {
  id: string;
  type: 'command' | 'stdout' | 'stderr' | 'info';
  text: string;
  cwd?: string;
  timestamp: string;
}

export interface TerminalSession {
  id: string;
  name: string;
  cwd: string;
  entries: TerminalEntry[];
  history: string[];
}

export interface DbColumn {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
}

export interface DbTableInfo {
  name: string;
  rowCount: number;
  columns: DbColumn[];
}

export interface DbSummary {
  name: string;
  fileName: string;
  sizeBytes: number;
  tableCount: number;
  modifiedAt: string;
}

export interface SqlExecutionResponse {
  ok: boolean;
  columns: string[];
  rows: Array<Array<string | number | null>>;
  rowCount: number;
  message: string;
  error?: string;
  durationMs: number;
}
