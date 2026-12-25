import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { loadNodeRuntime } from '@php-wasm/node';
import { PHP } from '@php-wasm/universal';
import { getProjectDir, resolveSafeProjectPath } from './workspace.ts';

const MAX_OUTPUT_BYTES = 256 * 1024;
const activePythonProcesses = new Map<string, ChildProcess>();

let phpProcessCounter = 1;
let cachedPythonVersion: string | null = null;
let cachedPhpVersion: string | null = null;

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

export interface PhpHttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: Buffer;
  stderr: string;
  durationMs: number;
}

export async function getPythonVersion(): Promise<string> {
  if (cachedPythonVersion) return cachedPythonVersion;
  return new Promise((resolve) => {
    const proc = spawn('/usr/bin/python3', ['--version'], { shell: false });
    let out = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.stderr.on('data', (d) => (out += d.toString()));
    proc.on('close', () => {
      cachedPythonVersion = out.trim().replace(/^Python\s+/i, '') || 'Unavailable';
      resolve(cachedPythonVersion);
    });
    proc.on('error', () => {
      cachedPythonVersion = 'Unavailable';
      resolve(cachedPythonVersion);
    });
  });
}

export async function getPhpVersion(): Promise<string> {
  if (cachedPhpVersion) return cachedPhpVersion;
  try {
    const php = await createPhpInstance();
    const res = await php.run({ code: '<?php echo PHP_VERSION; ?>' });
    cachedPhpVersion = res.text.trim() || '8.3';
    return cachedPhpVersion;
  } catch {
    return 'Unavailable';
  }
}

async function createPhpInstance(): Promise<PHP> {
  const id = phpProcessCounter++;
  const asyncifyDir = path.resolve(process.cwd(), 'node_modules/@php-wasm/node-8-3/asyncify');
  const runtime = await loadNodeRuntime('8.3', {
    emscriptenOptions: {
      processId: id,
      locateFile: (file: string) => {
        if (file.endsWith('.wasm') && !file.includes('/')) {
          const nested = path.join(asyncifyDir, '8_3_37', file);
          if (fs.existsSync(nested)) return nested;
        }
        const direct = path.join(asyncifyDir, file);
        if (fs.existsSync(direct)) return direct;
        return file;
      },
    },
  });
  return new PHP(runtime);
}

export function runPythonScript(opts: {
  projectId: string;
  filePath?: string;
  code?: string;
  args?: string[];
  timeoutMs?: number;
  runId?: string;
}): Promise<ExecutionResult> {
  const start = Date.now();
  const projectDir = getProjectDir(opts.projectId);
  const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? 10000, 1000), 30000);
  const runId = opts.runId || `py-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  let spawnArgs: string[];
  if (opts.code !== undefined) {
    spawnArgs = ['-B', '-c', opts.code, ...(opts.args ?? [])];
  } else {
    const target = resolveSafeProjectPath(opts.projectId, opts.filePath || 'main.py');
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      return Promise.resolve({
        engine: 'python',
        stdout: '',
        stderr: `File not found: ${opts.filePath || 'main.py'}`,
        exitCode: 1,
        durationMs: Date.now() - start,
        timedOut: false,
        cancelled: false,
        runId,
      });
    }
    spawnArgs = ['-B', target, ...(opts.args ?? [])];
  }

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let cancelled = false;
    let settled = false;

    const proc = spawn('/usr/bin/python3', spawnArgs, {
      cwd: projectDir,
      shell: false,
      env: {
        PATH: '/usr/bin:/bin',
        HOME: projectDir,
        PYTHONDONTWRITEBYTECODE: '1',
        PYTHONUNBUFFERED: '1',
        PYTHONNOUSERSITE: '1',
        LANG: 'C.UTF-8',
      },
    });

    activePythonProcesses.set(runId, proc);

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGKILL');
    }, timeoutMs);

    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activePythonProcesses.delete(runId);
      resolve({
        engine: 'python',
        stdout,
        stderr,
        exitCode,
        durationMs: Date.now() - start,
        timedOut,
        cancelled,
        runId,
      });
    };

    proc.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf-8');
        if (stdout.length >= MAX_OUTPUT_BYTES) {
          stdout = stdout.slice(0, MAX_OUTPUT_BYTES) + '\n[Output truncated at 256 KB]';
          proc.kill('SIGTERM');
        }
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf-8');
        if (stderr.length >= MAX_OUTPUT_BYTES) {
          stderr = stderr.slice(0, MAX_OUTPUT_BYTES) + '\n[Error output truncated at 256 KB]';
          proc.kill('SIGTERM');
        }
      }
    });

    proc.on('close', (code, signal) => {
      if (signal === 'SIGKILL' && !timedOut) cancelled = true;
      if (signal === 'SIGTERM' && !timedOut) cancelled = true;
      finish(code);
    });

    proc.on('error', (err) => {
      stderr += err.message;
      finish(1);
    });
  });
}

export function stopPythonRun(runId?: string): number {
  let stopped = 0;
  if (runId) {
    const proc = activePythonProcesses.get(runId);
    if (proc) {
      proc.kill('SIGKILL');
      activePythonProcesses.delete(runId);
      stopped += 1;
    }
    return stopped;
  }
  for (const [id, proc] of activePythonProcesses.entries()) {
    proc.kill('SIGKILL');
    activePythonProcesses.delete(id);
    stopped += 1;
  }
  return stopped;
}

function syncProjectToPhpVfs(php: PHP, projectId: string, mountPath = '/workspace'): void {
  const projectDir = getProjectDir(projectId);
  if (!php.fileExists(mountPath)) {
    php.mkdirTree(mountPath);
  }
  const walk = (diskDir: string, vfsDir: string) => {
    const entries = fs.readdirSync(diskDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.codedev-')) continue;
      const diskPath = path.join(diskDir, entry.name);
      const vfsPath = `${vfsDir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!php.fileExists(vfsPath)) php.mkdirTree(vfsPath);
        walk(diskPath, vfsPath);
      } else {
        const buf = fs.readFileSync(diskPath);
        php.writeFile(vfsPath, new Uint8Array(buf));
      }
    }
  };
  walk(projectDir, mountPath);
}

function syncPhpVfsBackToProject(php: PHP, projectId: string, mountPath = '/workspace'): void {
  const projectDir = getProjectDir(projectId);
  const walk = (vfsDir: string, diskDir: string) => {
    let entries: string[] = [];
    try {
      entries = php.listFiles(vfsDir);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === '.' || name === '..' || name.startsWith('.codedev-')) continue;
      const vfsPath = `${vfsDir}/${name}`;
      const diskPath = resolveSafeProjectPath(projectId, path.relative(projectDir, path.join(diskDir, name)));
      if (php.isDir(vfsPath)) {
        if (!fs.existsSync(diskPath)) fs.mkdirSync(diskPath, { recursive: true });
        walk(vfsPath, diskPath);
      } else {
        try {
          const data = php.readFileAsBuffer(vfsPath);
          fs.mkdirSync(path.dirname(diskPath), { recursive: true });
          fs.writeFileSync(diskPath, data);
        } catch {
          // ignore transient vfs reads
        }
      }
    }
  };
  walk(mountPath, projectDir);
}

export async function runPhpInstant(opts: {
  projectId: string;
  filePath?: string;
  code?: string;
  timeoutMs?: number;
}): Promise<ExecutionResult> {
  const start = Date.now();
  const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? 10000, 1000), 30000);
  const mountPath = '/workspace';

  let php: PHP;
  try {
    php = await createPhpInstance();
  } catch (err) {
    return {
      engine: 'php',
      stdout: '',
      stderr: `Failed to initialize PHP 8.3 WebAssembly runtime: ${err instanceof Error ? err.message : String(err)}`,
      exitCode: 1,
      durationMs: Date.now() - start,
      timedOut: false,
      cancelled: false,
    };
  }

  try {
    syncProjectToPhpVfs(php, opts.projectId, mountPath);
    php.chdir(mountPath);

    const runPromise = (async () => {
      if (opts.code !== undefined) {
        return php.run({
          code: opts.code,
        });
      }
      const rel = (opts.filePath || 'index.php').replace(/^\/+/, '');
      const diskPath = resolveSafeProjectPath(opts.projectId, rel);
      if (!fs.existsSync(diskPath) || fs.statSync(diskPath).isDirectory()) {
        throw new Error(`File not found: ${rel}`);
      }
      php.chdir(path.posix.dirname(`${mountPath}/${rel}`));
      return php.run({
        scriptPath: `${mountPath}/${rel}`,
      });
    })();

    let timedOut = false;
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        timedOut = true;
        reject(new Error(`PHP execution timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    const response = await Promise.race([runPromise, timeoutPromise]);
    syncPhpVfsBackToProject(php, opts.projectId, mountPath);

    return {
      engine: 'php',
      stdout: response.text.slice(0, MAX_OUTPUT_BYTES),
      stderr: (response.errors || '').slice(0, MAX_OUTPUT_BYTES),
      exitCode: response.exitCode,
      durationMs: Date.now() - start,
      timedOut,
      cancelled: false,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      engine: 'php',
      stdout: '',
      stderr: msg,
      exitCode: 1,
      durationMs: Date.now() - start,
      timedOut: msg.includes('timed out'),
      cancelled: false,
    };
  }
}

export async function executePhpHttpRequest(opts: {
  projectId: string;
  scriptRelPath: string;
  method: string;
  requestUri: string;
  headers: Record<string, string>;
  body: Buffer;
  serverPort: number;
}): Promise<PhpHttpResponse> {
  const start = Date.now();
  const mountPath = '/workspace';
  const sessionDir = '/tmp/php-sessions';

  const php = await createPhpInstance();
  syncProjectToPhpVfs(php, opts.projectId, mountPath);
  if (!php.fileExists(sessionDir)) php.mkdirTree(sessionDir);

  // Persist lightweight sessions per project inside .codedev-sessions
  const diskSessionDir = path.join(getProjectDir(opts.projectId), '.codedev-sessions');
  if (!fs.existsSync(diskSessionDir)) fs.mkdirSync(diskSessionDir, { recursive: true });
  for (const fname of fs.readdirSync(diskSessionDir)) {
    try {
      const content = fs.readFileSync(path.join(diskSessionDir, fname));
      php.writeFile(`${sessionDir}/${fname}`, new Uint8Array(content));
    } catch {
      // ignore
    }
  }

  php.chdir(mountPath);

  const scriptVfsPath = `${mountPath}/${opts.scriptRelPath.replace(/^\/+/, '')}`;
  const reqHeaders: Record<string, string> = {
    ...opts.headers,
    host: `127.0.0.1:${opts.serverPort}`,
  };

  const parsedUrl = new URL(`http://127.0.0.1:${opts.serverPort}${opts.requestUri}`);
  const requestUriWithScript = `${parsedUrl.pathname.endsWith('.php') ? parsedUrl.pathname : '/' + opts.scriptRelPath.replace(/^\/+/, '')}${parsedUrl.search}`;

  const response = await php.run({
    method: opts.method.toUpperCase() as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS',
    relativeUri: requestUriWithScript,
    scriptPath: scriptVfsPath,
    headers: reqHeaders,
    body: opts.body.length > 0 ? new Uint8Array(opts.body) : undefined,
    $_SERVER: {
      DOCUMENT_ROOT: mountPath,
      SCRIPT_FILENAME: scriptVfsPath,
      REQUEST_URI: opts.requestUri,
      SERVER_NAME: '127.0.0.1',
      SERVER_PORT: String(opts.serverPort),
    },
  });

  // Save session files back to disk so sessions persist across requests
  try {
    const sessFiles = php.listFiles(sessionDir);
    for (const fname of sessFiles) {
      if (fname === '.' || fname === '..' || !fname.startsWith('sess_')) continue;
      const buf = php.readFileAsBuffer(`${sessionDir}/${fname}`);
      fs.writeFileSync(path.join(diskSessionDir, fname), buf);
    }
  } catch {
    // ignore session write issues
  }

  const outHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(response.headers || {})) {
    if (Array.isArray(v)) {
      outHeaders[k.toLowerCase()] = v.join('; ');
    } else if (v !== undefined) {
      outHeaders[k.toLowerCase()] = String(v);
    }
  }
  if (!outHeaders['content-type']) {
    outHeaders['content-type'] = 'text/html; charset=UTF-8';
  }

  return {
    statusCode: response.httpStatusCode || 200,
    headers: outHeaders,
    body: Buffer.from(response.bytes),
    stderr: response.errors || '',
    durationMs: Date.now() - start,
  };
}

export async function getPythonPackages(): Promise<{
  pythonVersion: string;
  pipAvailable: boolean;
  stdlibModules: string[];
  installedPackages: Array<{ name: string; version: string }>;
}> {
  const version = await getPythonVersion();
  const script = `
import json, sys
stdlib = sorted(list(getattr(sys, "stdlib_module_names", set())))
installed = []
try:
    import importlib.metadata as md
    for dist in sorted(md.distributions(), key=lambda d: (d.metadata.get("Name") or "").lower()):
        name = dist.metadata.get("Name")
        if name:
            installed.append({"name": name, "version": dist.version or "unknown"})
except Exception:
    pass
print(json.dumps({"stdlib": stdlib, "installed": installed}))
`;
  return new Promise((resolve) => {
    const proc = spawn('/usr/bin/python3', ['-c', script], { shell: false });
    let out = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.on('close', () => {
      try {
        const parsed = JSON.parse(out);
        resolve({
          pythonVersion: version,
          pipAvailable: false,
          stdlibModules: Array.isArray(parsed.stdlib) ? parsed.stdlib : [],
          installedPackages: Array.isArray(parsed.installed) ? parsed.installed : [],
        });
      } catch {
        resolve({
          pythonVersion: version,
          pipAvailable: false,
          stdlibModules: [],
          installedPackages: [],
        });
      }
    });
    proc.on('error', () => {
      resolve({
        pythonVersion: version,
        pipAvailable: false,
        stdlibModules: [],
        installedPackages: [],
      });
    });
  });
}
