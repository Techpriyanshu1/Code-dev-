import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { WORKSPACE_ROOT, ensureWorkspaceRoot } from './workspace.ts';

export const DB_DIR = path.join(WORKSPACE_ROOT, '.databases');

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

const SQLITE_BRIDGE = `
import json, sqlite3, sys, time

payload = json.loads(sys.stdin.read())
op = payload.get("op")
db_path = payload.get("dbPath")

def connect():
    conn = sqlite3.connect(db_path, timeout=10)
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def quote_ident(name):
    return '"' + str(name).replace('"', '""') + '"'

try:
    if op == "inspect":
        conn = connect()
        cur = conn.cursor()
        tables = []
        for (tname,) in cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;").fetchall():
            cols = []
            for row in cur.execute(f"PRAGMA table_info({quote_ident(tname)});").fetchall():
                cols.append({
                    "cid": row[0],
                    "name": row[1],
                    "type": row[2] or "TEXT",
                    "notnull": row[3],
                    "dflt_value": row[4],
                    "pk": row[5],
                })
            cnt = cur.execute(f"SELECT COUNT(*) FROM {quote_ident(tname)};").fetchone()[0]
            tables.append({"name": tname, "rowCount": cnt, "columns": cols})
        conn.close()
        print(json.dumps({"ok": True, "tables": tables, "sqliteVersion": sqlite3.sqlite_version}))

    elif op == "init":
        conn = connect()
        conn.close()
        print(json.dumps({"ok": True}))

    elif op == "rows":
        table = payload["table"]
        limit = int(payload.get("limit", 100))
        offset = int(payload.get("offset", 0))
        conn = connect()
        cur = conn.cursor()
        exists = cur.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
        if not exists:
            conn.close()
            print(json.dumps({"ok": False, "error": f"Table '{table}' does not exist."}))
            sys.exit(0)
        cur.execute(f"SELECT rowid AS _rowid_, * FROM {quote_ident(table)} LIMIT ? OFFSET ?", (limit, offset))
        columns = [d[0] for d in cur.description] if cur.description else []
        rows = []
        for r in cur.fetchall():
            rows.append([v.decode("utf-8", errors="replace") if isinstance(v, (bytes, bytearray)) else v for v in r])
        total = cur.execute(f"SELECT COUNT(*) FROM {quote_ident(table)}").fetchone()[0]
        conn.close()
        print(json.dumps({"ok": True, "columns": columns, "rows": rows, "total": total}))

    elif op == "insert":
        table = payload["table"]
        values = payload.get("values", {})
        conn = connect()
        cur = conn.cursor()
        exists = cur.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
        if not exists:
            conn.close()
            print(json.dumps({"ok": False, "error": f"Table '{table}' does not exist."}))
            sys.exit(0)
        cols = list(values.keys())
        if not cols:
            cur.execute(f"INSERT INTO {quote_ident(table)} DEFAULT VALUES")
        else:
            col_sql = ", ".join(quote_ident(c) for c in cols)
            placeholders = ", ".join(["?"] * len(cols))
            vals = [None if values[c] == "" else values[c] for c in cols]
            cur.execute(f"INSERT INTO {quote_ident(table)} ({col_sql}) VALUES ({placeholders})", vals)
        conn.commit()
        rowid = cur.lastrowid
        conn.close()
        print(json.dumps({"ok": True, "rowid": rowid}))

    elif op == "delete_row":
        table = payload["table"]
        rowid = int(payload["rowid"])
        conn = connect()
        cur = conn.cursor()
        exists = cur.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
        if not exists:
            conn.close()
            print(json.dumps({"ok": False, "error": f"Table '{table}' does not exist."}))
            sys.exit(0)
        cur.execute(f"DELETE FROM {quote_ident(table)} WHERE rowid = ?", (rowid,))
        conn.commit()
        deleted = cur.rowcount
        conn.close()
        print(json.dumps({"ok": True, "deleted": deleted}))

    elif op == "drop_table":
        table = payload["table"]
        conn = connect()
        cur = conn.cursor()
        exists = cur.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
        if not exists:
            conn.close()
            print(json.dumps({"ok": False, "error": f"Table '{table}' does not exist."}))
            sys.exit(0)
        cur.execute(f"DROP TABLE {quote_ident(table)}")
        conn.commit()
        conn.close()
        print(json.dumps({"ok": True}))

    elif op == "query":
        sql = payload.get("sql", "").strip()
        if not sql:
            print(json.dumps({"ok": False, "error": "SQL query is empty.", "columns": [], "rows": [], "rowCount": 0, "durationMs": 0}))
            sys.exit(0)
        t0 = time.time()
        conn = connect()
        cur = conn.cursor()
        # Use executescript when multiple statements are present (ignoring trailing ;)
        statements = [s.strip() for s in sql.split(";") if s.strip()]
        if len(statements) > 1:
            cur.executescript(sql)
            conn.commit()
            ms = int((time.time() - t0) * 1000)
            conn.close()
            print(json.dumps({
                "ok": True,
                "columns": [],
                "rows": [],
                "rowCount": len(statements),
                "message": f"Executed {len(statements)} SQL statements successfully.",
                "durationMs": ms,
            }))
        else:
            cur.execute(statements[0])
            if cur.description:
                columns = [d[0] for d in cur.description]
                raw_rows = cur.fetchmany(500)
                rows = [[v.decode("utf-8", errors="replace") if isinstance(v, (bytes, bytearray)) else v for v in r] for r in raw_rows]
                conn.commit()
                ms = int((time.time() - t0) * 1000)
                conn.close()
                print(json.dumps({
                    "ok": True,
                    "columns": columns,
                    "rows": rows,
                    "rowCount": len(rows),
                    "message": f"Returned {len(rows)} row(s).",
                    "durationMs": ms,
                }))
            else:
                conn.commit()
                affected = cur.rowcount if cur.rowcount is not None and cur.rowcount >= 0 else 0
                ms = int((time.time() - t0) * 1000)
                conn.close()
                print(json.dumps({
                    "ok": True,
                    "columns": [],
                    "rows": [],
                    "rowCount": affected,
                    "message": f"Query OK ({affected} row(s) affected).",
                    "durationMs": ms,
                }))

    elif op == "dump":
        conn = connect()
        dump_sql = "\\n".join(conn.iterdump()) + "\\n"
        conn.close()
        print(json.dumps({"ok": True, "sql": dump_sql}))

    elif op == "import_sql":
        sql = payload.get("sql", "")
        conn = connect()
        conn.executescript(sql)
        conn.commit()
        conn.close()
        print(json.dumps({"ok": True}))

    else:
        print(json.dumps({"ok": False, "error": f"Unknown operation: {op}"}))
except Exception as exc:
    print(json.dumps({"ok": False, "error": str(exc)}))
`;

export function ensureDbDir(): void {
  ensureWorkspaceRoot();
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }
}

export function isValidDbName(name: string): boolean {
  return typeof name === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(name);
}

export function isValidIdentifier(ident: string): boolean {
  return typeof ident === 'string' && /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(ident);
}

export function resolveDbPath(name: string): string {
  ensureDbDir();
  if (!isValidDbName(name)) {
    throw new Error('Invalid database name. Use letters, numbers, underscores, or hyphens.');
  }
  const resolved = path.resolve(DB_DIR, `${name}.sqlite`);
  if (!resolved.startsWith(DB_DIR + path.sep)) {
    throw new Error('Database path escapes storage directory.');
  }
  return resolved;
}

function callBridge<T>(payload: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const proc = spawn('/usr/bin/python3', ['-c', SQLITE_BRIDGE], {
      shell: false,
      env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' },
    });
    let out = '';
    let err = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.stderr.on('data', (d) => (err += d.toString()));
    proc.on('close', (code) => {
      if (!out.trim()) {
        return reject(new Error(err.trim() || `SQLite bridge exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(out) as T);
      } catch {
        reject(new Error(`Invalid SQLite bridge response: ${out.slice(0, 200)}`));
      }
    });
    proc.on('error', reject);
    proc.stdin.write(JSON.stringify(payload));
    proc.stdin.end();
  });
}

export async function seedDefaultDatabaseIfEmpty(): Promise<void> {
  ensureDbDir();
  const files = fs.readdirSync(DB_DIR).filter((f) => f.endsWith('.sqlite'));
  if (files.length > 0) return;

  const dbPath = resolveDbPath('codedev_demo');
  await callBridge({
    op: 'import_sql',
    dbPath,
    sql: `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Developer',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);
INSERT INTO users (username, role) VALUES ('u30216997', 'Owner');
INSERT INTO users (username, role) VALUES ('guest_dev', 'Developer');
INSERT INTO notes (title, body, user_id) VALUES ('Welcome to SQL Manager', 'Create tables, browse rows, run SQL queries, and export .sql dumps locally.', 1);
INSERT INTO notes (title, body, user_id) VALUES ('Offline Ready', 'All databases are stored locally as SQLite 3 files.', 1);
`,
  });
}

export async function listDatabases(): Promise<{
  databases: DbSummary[];
  sqliteVersion: string;
}> {
  ensureDbDir();
  await seedDefaultDatabaseIfEmpty();
  const files = fs.readdirSync(DB_DIR).filter((f) => f.endsWith('.sqlite')).sort();
  const databases: DbSummary[] = [];
  let sqliteVersion = '3.40.1';

  for (const fileName of files) {
    const name = fileName.replace(/\.sqlite$/, '');
    const full = path.join(DB_DIR, fileName);
    const stat = fs.statSync(full);
    try {
      const info = await callBridge<{ ok: boolean; tables: DbTableInfo[]; sqliteVersion?: string }>({
        op: 'inspect',
        dbPath: full,
      });
      if (info.sqliteVersion) sqliteVersion = info.sqliteVersion;
      databases.push({
        name,
        fileName,
        sizeBytes: stat.size,
        tableCount: info.ok ? info.tables.length : 0,
        modifiedAt: stat.mtime.toISOString(),
      });
    } catch {
      databases.push({
        name,
        fileName,
        sizeBytes: stat.size,
        tableCount: 0,
        modifiedAt: stat.mtime.toISOString(),
      });
    }
  }
  return { databases, sqliteVersion };
}

export async function createDatabase(name: string): Promise<void> {
  const dbPath = resolveDbPath(name);
  if (fs.existsSync(dbPath)) {
    throw new Error(`Database '${name}' already exists.`);
  }
  const res = await callBridge<{ ok: boolean; error?: string }>({ op: 'init', dbPath });
  if (!res.ok) throw new Error(res.error || 'Could not create database');
}

export function deleteDatabase(name: string): void {
  const dbPath = resolveDbPath(name);
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Database '${name}' not found.`);
  }
  fs.unlinkSync(dbPath);
}

export async function inspectDatabase(name: string): Promise<{
  tables: DbTableInfo[];
  sqliteVersion: string;
}> {
  const dbPath = resolveDbPath(name);
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Database '${name}' not found.`);
  }
  const res = await callBridge<{ ok: boolean; tables: DbTableInfo[]; sqliteVersion: string; error?: string }>({
    op: 'inspect',
    dbPath,
  });
  if (!res.ok) throw new Error(res.error || 'Failed to inspect database');
  return { tables: res.tables, sqliteVersion: res.sqliteVersion };
}

export async function executeSqlQuery(name: string, sql: string): Promise<SqlExecutionResponse> {
  const dbPath = resolveDbPath(name);
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Database '${name}' not found.`);
  }
  const res = await callBridge<SqlExecutionResponse>({ op: 'query', dbPath, sql });
  return {
    ok: Boolean(res.ok),
    columns: res.columns || [],
    rows: res.rows || [],
    rowCount: res.rowCount || 0,
    message: res.message || '',
    error: res.error,
    durationMs: res.durationMs || 0,
  };
}

export async function getTableRows(
  name: string,
  table: string,
  limit = 100,
  offset = 0
): Promise<{ columns: string[]; rows: Array<Array<string | number | null>>; total: number }> {
  const dbPath = resolveDbPath(name);
  const res = await callBridge<{
    ok: boolean;
    columns: string[];
    rows: Array<Array<string | number | null>>;
    total: number;
    error?: string;
  }>({ op: 'rows', dbPath, table, limit, offset });
  if (!res.ok) throw new Error(res.error || 'Failed to read table rows');
  return { columns: res.columns, rows: res.rows, total: res.total };
}

export async function insertTableRow(
  name: string,
  table: string,
  values: Record<string, string | number | null>
): Promise<number> {
  const dbPath = resolveDbPath(name);
  const res = await callBridge<{ ok: boolean; rowid: number; error?: string }>({
    op: 'insert',
    dbPath,
    table,
    values,
  });
  if (!res.ok) throw new Error(res.error || 'Insert failed');
  return res.rowid;
}

export async function deleteTableRow(name: string, table: string, rowid: number): Promise<void> {
  const dbPath = resolveDbPath(name);
  const res = await callBridge<{ ok: boolean; error?: string }>({
    op: 'delete_row',
    dbPath,
    table,
    rowid,
  });
  if (!res.ok) throw new Error(res.error || 'Delete row failed');
}

export async function createTableVisual(
  name: string,
  tableName: string,
  columns: Array<{
    name: string;
    type: string;
    primaryKey?: boolean;
    autoIncrement?: boolean;
    notNull?: boolean;
  }>
): Promise<void> {
  if (!isValidIdentifier(tableName)) {
    throw new Error('Invalid table name. Use letters, numbers, and underscores.');
  }
  const allowedTypes = new Set(['INTEGER', 'TEXT', 'REAL', 'BLOB', 'NUMERIC']);
  if (!Array.isArray(columns) || columns.length === 0) {
    throw new Error('Add at least one column.');
  }
  const colDefs = columns.map((col) => {
    if (!isValidIdentifier(col.name)) {
      throw new Error(`Invalid column name: ${col.name}`);
    }
    const safeType = allowedTypes.has(col.type.toUpperCase()) ? col.type.toUpperCase() : 'TEXT';
    const parts = [`"${col.name}"`, safeType];
    if (col.primaryKey) {
      parts.push('PRIMARY KEY');
      if (col.autoIncrement && safeType === 'INTEGER') parts.push('AUTOINCREMENT');
    } else if (col.notNull) {
      parts.push('NOT NULL');
    }
    return parts.join(' ');
  });

  const sql = `CREATE TABLE "${tableName}" (\n  ${colDefs.join(',\n  ')}\n);`;
  const res = await executeSqlQuery(name, sql);
  if (!res.ok) throw new Error(res.error || 'Failed to create table');
}

export async function dropTable(name: string, table: string): Promise<void> {
  const dbPath = resolveDbPath(name);
  const res = await callBridge<{ ok: boolean; error?: string }>({
    op: 'drop_table',
    dbPath,
    table,
  });
  if (!res.ok) throw new Error(res.error || 'Failed to drop table');
}

export async function exportDatabaseSql(name: string): Promise<string> {
  const dbPath = resolveDbPath(name);
  const res = await callBridge<{ ok: boolean; sql: string; error?: string }>({
    op: 'dump',
    dbPath,
  });
  if (!res.ok) throw new Error(res.error || 'Export failed');
  return res.sql;
}

export async function importDatabaseSql(name: string, sql: string): Promise<void> {
  const dbPath = resolveDbPath(name);
  const res = await callBridge<{ ok: boolean; error?: string }>({
    op: 'import_sql',
    dbPath,
    sql,
  });
  if (!res.ok) throw new Error(res.error || 'Import failed');
}
