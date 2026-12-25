import http from 'http';
import fs from 'fs';
import path from 'path';
import { getProjectDir, resolveSafeProjectPath, readAllProjectMeta } from './workspace.ts';
import { executePhpHttpRequest } from './runtimeEngines.ts';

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

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

let activeServer: http.Server | null = null;
let state: LocalServerState = {
  running: false,
  projectId: null,
  projectName: null,
  host: '127.0.0.1',
  port: 8080,
  url: null,
  startedAt: null,
  requestCount: 0,
  errorCount: 0,
  logs: [],
  lastError: null,
};

function addLog(entry: Omit<ServerLogEntry, 'id' | 'timestamp'>): void {
  state.logs.unshift({
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  });
  if (state.logs.length > 150) {
    state.logs = state.logs.slice(0, 150);
  }
}

export function getServerState(): LocalServerState {
  return { ...state, logs: [...state.logs] };
}

export async function handleProjectHttpRequest(opts: {
  projectId: string;
  method: string;
  requestUri: string;
  headers: Record<string, string>;
  body: Buffer;
  serverPort: number;
}): Promise<{
  statusCode: number;
  headers: Record<string, string>;
  body: Buffer;
  stderr: string;
  durationMs: number;
}> {
  const start = Date.now();
  const parsed = new URL(opts.requestUri || '/', `http://127.0.0.1:${opts.serverPort}`);
  const cleanPath = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
  const projectDir = getProjectDir(opts.projectId);

  if (!fs.existsSync(projectDir)) {
    return {
      statusCode: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: Buffer.from(`Invalid document root for project: ${opts.projectId}`),
      stderr: `Document root missing: ${opts.projectId}`,
      durationMs: Date.now() - start,
    };
  }

  let candidateRel = cleanPath;
  let candidateAbs = resolveSafeProjectPath(opts.projectId, candidateRel);

  // If requesting directory, resolve index.php -> index.html -> home.php
  if (fs.existsSync(candidateAbs) && fs.statSync(candidateAbs).isDirectory()) {
    const indexes = ['index.php', 'index.html', 'home.php', 'index.htm'];
    const found = indexes.find((idx) => fs.existsSync(path.join(candidateAbs, idx)));
    if (!found) {
      return {
        statusCode: 404,
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: Buffer.from(
          `<!doctype html><html><body style="font-family:system-ui;padding:32px"><h2>404 — No Index File</h2><p>Create <code>index.php</code> or <code>index.html</code> in this project.</p></body></html>`
        ),
        stderr: 'Missing index file in project directory',
        durationMs: Date.now() - start,
      };
    }
    candidateRel = candidateRel ? `${candidateRel}/${found}` : found;
    candidateAbs = resolveSafeProjectPath(opts.projectId, candidateRel);
  }

  if (!fs.existsSync(candidateAbs)) {
    return {
      statusCode: 404,
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: Buffer.from(
        `<!doctype html><html><body style="font-family:system-ui;padding:32px"><h2>404 Not Found</h2><p>File <code>${cleanPath.replace(/</g, '&lt;')}</code> does not exist.</p></body></html>`
      ),
      stderr: `Not found: /${cleanPath}`,
      durationMs: Date.now() - start,
    };
  }

  if (candidateAbs.toLowerCase().endsWith('.php')) {
    return executePhpHttpRequest({
      projectId: opts.projectId,
      scriptRelPath: candidateRel,
      method: opts.method,
      requestUri: opts.requestUri,
      headers: opts.headers,
      body: opts.body,
      serverPort: opts.serverPort,
    });
  }

  const ext = path.extname(candidateAbs).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const fileBuf = fs.readFileSync(candidateAbs);
  return {
    statusCode: 200,
    headers: { 'content-type': contentType },
    body: fileBuf,
    stderr: '',
    durationMs: Date.now() - start,
  };
}

export async function startLocalServer(projectId: string, preferredPort?: number): Promise<LocalServerState> {
  if (activeServer) {
    await stopLocalServer();
  }

  const projectDir = getProjectDir(projectId);
  if (!fs.existsSync(projectDir)) {
    state.lastError = `Invalid document root: project '${projectId}' does not exist.`;
    addLog({ level: 'error', message: state.lastError });
    throw new Error(state.lastError);
  }

  const meta = readAllProjectMeta().find((p) => p.id === projectId);
  const requestedPort = preferredPort && preferredPort >= 1024 && preferredPort <= 65535 ? preferredPort : 8080;

  const tryBind = (port: number): Promise<http.Server> =>
    new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', async () => {
          const reqBody = Buffer.concat(chunks);
          const headers: Record<string, string> = {};
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === 'string') headers[k.toLowerCase()] = v;
            else if (Array.isArray(v)) headers[k.toLowerCase()] = v.join('; ');
          }

          try {
            const result = await handleProjectHttpRequest({
              projectId,
              method: req.method || 'GET',
              requestUri: req.url || '/',
              headers,
              body: reqBody,
              serverPort: port,
            });

            state.requestCount += 1;
            if (result.statusCode >= 400 || result.stderr) {
              if (result.stderr) {
                state.errorCount += 1;
                addLog({
                  level: 'error',
                  method: req.method || 'GET',
                  path: req.url || '/',
                  statusCode: result.statusCode,
                  durationMs: result.durationMs,
                  message: result.stderr.trim().slice(0, 400),
                });
              }
            }
            addLog({
              level: 'request',
              method: req.method || 'GET',
              path: req.url || '/',
              statusCode: result.statusCode,
              durationMs: result.durationMs,
              message: `${req.method || 'GET'} ${req.url || '/'} -> ${result.statusCode} (${result.durationMs}ms)`,
            });

            for (const [k, v] of Object.entries(result.headers)) {
              if (k === 'content-length' || k === 'transfer-encoding') continue;
              res.setHeader(k, v);
            }
            res.statusCode = result.statusCode;
            res.end(result.body);
          } catch (err) {
            state.errorCount += 1;
            const msg = err instanceof Error ? err.message : String(err);
            addLog({ level: 'error', method: req.method, path: req.url, statusCode: 500, message: msg });
            res.statusCode = 500;
            res.setHeader('content-type', 'text/plain; charset=utf-8');
            res.end(`Server error: ${msg}`);
          }
        });
      });

      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', reject);
        resolve(server);
      });
    });

  let boundPort = requestedPort;
  let server: http.Server | null = null;
  let conflictMsg: string | null = null;

  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      server = await tryBind(requestedPort + attempt);
      boundPort = requestedPort + attempt;
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EADDRINUSE' && attempt === 0) {
        conflictMsg = `Port ${requestedPort} was in use; switched automatically to an available port.`;
      } else if (code !== 'EADDRINUSE') {
        state.lastError = err instanceof Error ? err.message : String(err);
        addLog({ level: 'error', message: state.lastError });
        throw err;
      }
    }
  }

  if (!server) {
    state.lastError = `No free loopback port found between ${requestedPort} and ${requestedPort + 14}.`;
    addLog({ level: 'error', message: state.lastError });
    throw new Error(state.lastError);
  }

  activeServer = server;
  state = {
    running: true,
    projectId,
    projectName: meta?.name || projectId,
    host: '127.0.0.1',
    port: boundPort,
    url: `http://127.0.0.1:${boundPort}/`,
    startedAt: new Date().toISOString(),
    requestCount: 0,
    errorCount: 0,
    logs: [],
    lastError: null,
  };

  if (conflictMsg) {
    addLog({ level: 'info', message: conflictMsg });
  }
  addLog({
    level: 'info',
    message: `Started loopback server for "${state.projectName}" at ${state.url}`,
  });

  return getServerState();
}

export async function stopLocalServer(): Promise<LocalServerState> {
  if (activeServer) {
    await new Promise<void>((resolve) => {
      activeServer?.close(() => resolve());
      activeServer = null;
    });
    addLog({ level: 'info', message: `Stopped server on port ${state.port}` });
  }
  state = {
    ...state,
    running: false,
    url: null,
    startedAt: null,
  };
  return getServerState();
}

export function clearServerLogs(): void {
  state.logs = [];
}

export function recordProxyRequest(
  method: string,
  reqPath: string,
  statusCode: number,
  durationMs: number,
  stderr?: string
): void {
  if (!state.running) return;
  state.requestCount += 1;
  if (stderr) {
    state.errorCount += 1;
    addLog({ level: 'error', method, path: reqPath, statusCode, durationMs, message: stderr.trim().slice(0, 400) });
  }
  addLog({
    level: 'request',
    method,
    path: reqPath,
    statusCode,
    durationMs,
    message: `${method} ${reqPath} -> ${statusCode} (${durationMs}ms)`,
  });
}
