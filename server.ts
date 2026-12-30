import express from 'express';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import {
  WORKSPACE_ROOT,
  createProjectOnDisk,
  getDirectorySize,
  getProjectDir,
  isValidProjectId,
  listProjectFiles,
  readAllProjectMeta,
  resolveSafeProjectPath,
  seedDefaultProjectsIfEmpty,
  writeAllProjectMeta,
  type ProjectType,
} from './server/workspace.ts';
import {
  getPhpVersion,
  getPythonPackages,
  getPythonVersion,
  runPhpInstant,
  runPythonScript,
  stopPythonRun,
} from './server/runtimeEngines.ts';
import { executeTerminalCommand } from './server/terminalEngine.ts';
import {
  clearServerLogs,
  getServerState,
  handleProjectHttpRequest,
  recordProxyRequest,
  startLocalServer,
  stopLocalServer,
} from './server/localhostManager.ts';
import {
  createDatabase,
  createTableVisual,
  deleteDatabase,
  deleteTableRow,
  dropTable,
  executeSqlQuery,
  exportDatabaseSql,
  getTableRows,
  importDatabaseSql,
  insertTableRow,
  inspectDatabase,
  listDatabases,
  seedDefaultDatabaseIfEmpty,
} from './server/databaseEngine.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  seedDefaultProjectsIfEmpty();
  await seedDefaultDatabaseIfEmpty().catch(() => {});

  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));
  app.use(express.raw({ type: ['application/zip', 'application/octet-stream'], limit: '25mb' }));

  // Runtime status & storage summary
  app.get('/api/status', async (_req, res) => {
    try {
      const [pythonVersion, phpVersion] = await Promise.all([
        getPythonVersion(),
        getPhpVersion(),
      ]);
      const projects = readAllProjectMeta();
      const usedBytes = getDirectorySize(WORKSPACE_ROOT);
      res.json({
        python: {
          available: pythonVersion !== 'Unavailable',
          version: pythonVersion,
          engine: 'CPython 3.11 (local server process)',
        },
        php: {
          available: phpVersion !== 'Unavailable',
          version: phpVersion,
          engine: 'PHP 8.3 WebAssembly (@php-wasm/node)',
        },
        terminal: {
          available: true,
          mode: 'Isolated workspace shell',
        },
        server: getServerState(),
        storage: {
          workspacePath: '.codedev-workspace',
          usedBytes,
          projectCount: projects.length,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Python packages (honest report of stdlib + installed dists)
  app.get('/api/packages/python', async (_req, res) => {
    try {
      const info = await getPythonPackages();
      res.json(info);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Projects CRUD
  app.get('/api/projects', (_req, res) => {
    try {
      const projects = readAllProjectMeta().map((p) => {
        const dir = getProjectDir(p.id);
        return {
          ...p,
          sizeBytes: fs.existsSync(dir) ? getDirectorySize(dir) : 0,
        };
      });
      res.json({ projects });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/projects', (req, res) => {
    try {
      const { name, type, description, fileName, files, useTemplate } = req.body as {
        name?: string;
        type?: ProjectType;
        description?: string;
        fileName?: string;
        files?: Record<string, string>;
        useTemplate?: boolean;
      };

      const inferTypeFromFiles = (names: string[]): ProjectType => {
        if (names.some((n) => n.toLowerCase().endsWith('.php'))) return 'php';
        if (names.some((n) => n.toLowerCase().endsWith('.py'))) return 'python';
        if (names.some((n) => n.toLowerCase().endsWith('.html') || n.toLowerCase().endsWith('.htm'))) return 'html';
        return 'empty';
      };

      let customFiles: Record<string, string> | undefined;
      let resolvedType: ProjectType =
        type === 'html' || type === 'php' || type === 'python' || type === 'empty'
          ? type
          : 'empty';
      let projectName = (name || '').trim();

      if (files && typeof files === 'object' && Object.keys(files).length > 0) {
        // Pro Mode: custom editable file map
        const cleaned: Record<string, string> = {};
        for (const [k, v] of Object.entries(files)) {
          const safeKey = k.trim().replace(/\\/g, '/').replace(/^\/+/, '');
          if (!safeKey || safeKey.includes('..')) continue;
          cleaned[safeKey] = typeof v === 'string' ? v : '';
        }
        if (Object.keys(cleaned).length === 0) {
          return res.status(400).json({ error: 'Please provide at least one valid file name.' });
        }
        customFiles = cleaned;
        resolvedType = type ? resolvedType : inferTypeFromFiles(Object.keys(cleaned));
        if (!projectName) {
          projectName = Object.keys(cleaned)[0].split('/').pop() || 'Untitled Project';
        }
      } else if (!useTemplate) {
        // Standard Mode: ONLY the single requested file — no extra index.html, css, js, or README.md
        const rawFile = (fileName || projectName || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
        if (!rawFile || rawFile.includes('..')) {
          return res.status(400).json({ error: 'Please enter a valid file name.' });
        }
        customFiles = { [rawFile]: '' };
        resolvedType = type ? resolvedType : inferTypeFromFiles([rawFile]);
        if (!projectName) {
          projectName = rawFile.split('/').pop() || rawFile;
        }
      }

      const meta = createProjectOnDisk(
        projectName || 'Untitled Project',
        resolvedType,
        description,
        customFiles
      );
      res.status(201).json({ project: meta });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch('/api/projects/:id', (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: 'Invalid project ID' });
      const { name, description, lastOpenedFile } = req.body as {
        name?: string;
        description?: string;
        lastOpenedFile?: string;
      };
      const all = readAllProjectMeta();
      const idx = all.findIndex((p) => p.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Project not found' });
      all[idx] = {
        ...all[idx],
        name: typeof name === 'string' && name.trim() ? name.trim() : all[idx].name,
        description: typeof description === 'string' ? description : all[idx].description,
        lastOpenedFile: typeof lastOpenedFile === 'string' ? lastOpenedFile : all[idx].lastOpenedFile,
        updatedAt: new Date().toISOString(),
      };
      writeAllProjectMeta(all);
      res.json({ project: all[idx] });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/projects/:id/duplicate', (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: 'Invalid project ID' });
      const all = readAllProjectMeta();
      const original = all.find((p) => p.id === id);
      if (!original) return res.status(404).json({ error: 'Project not found' });
      const srcDir = getProjectDir(id);
      const customFiles: Record<string, string> = {};
      const entries = listProjectFiles(id);
      for (const e of entries) {
        if (e.isDirectory) continue;
        const abs = path.join(srcDir, e.path);
        customFiles[e.path] = fs.readFileSync(abs, 'utf-8');
      }
      const copy = createProjectOnDisk(
        `${original.name} Copy`,
        original.type,
        original.description,
        customFiles
      );
      res.status(201).json({ project: copy });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/projects/:id', async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: 'Invalid project ID' });
      const srv = getServerState();
      if (srv.running && srv.projectId === id) {
        await stopLocalServer();
      }
      const dir = getProjectDir(id);
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
      const remaining = readAllProjectMeta().filter((p) => p.id !== id);
      writeAllProjectMeta(remaining);
      res.json({ deleted: id });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ZIP export & import
  app.get('/api/projects/:id/export', async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: 'Invalid project ID' });
      const dir = getProjectDir(id);
      if (!fs.existsSync(dir)) return res.status(404).json({ error: 'Project not found' });

      const zip = new JSZip();
      const entries = listProjectFiles(id);
      for (const entry of entries) {
        if (entry.isDirectory) {
          zip.folder(entry.path);
        } else {
          const data = fs.readFileSync(resolveSafeProjectPath(id, entry.path));
          zip.file(entry.path, data);
        }
      }
      const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${id}.zip"`);
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/projects/import', async (req, res) => {
    try {
      const { name, type, files } = req.body as {
        name?: string;
        type?: ProjectType;
        files?: Record<string, string>;
      };
      if (!files || typeof files !== 'object' || Object.keys(files).length === 0) {
        return res.status(400).json({ error: 'ZIP archive contains no readable files.' });
      }
      const detectedType: ProjectType =
        type ||
        (Object.keys(files).some((f) => f.endsWith('.php'))
          ? 'php'
          : Object.keys(files).some((f) => f.endsWith('.py'))
          ? 'python'
          : Object.keys(files).some((f) => f.endsWith('.html'))
          ? 'html'
          : 'empty');
      const project = createProjectOnDisk(
        name || 'Imported Project',
        detectedType,
        'Imported from ZIP archive',
        files
      );
      res.status(201).json({ project });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Files CRUD
  app.get('/api/projects/:id/files', (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: 'Invalid project ID' });
      const files = listProjectFiles(id);
      res.json({ files });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/projects/:id/file', (req, res) => {
    try {
      const { id } = req.params;
      const relPath = String(req.query.path || '');
      if (!relPath) return res.status(400).json({ error: 'Missing path parameter' });
      const abs = resolveSafeProjectPath(id, relPath);
      if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        return res.status(404).json({ error: `File not found: ${relPath}` });
      }
      const content = fs.readFileSync(abs, 'utf-8');
      const stat = fs.statSync(abs);
      res.json({ path: relPath, content, size: stat.size, modifiedAt: stat.mtime.toISOString() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.put('/api/projects/:id/file', (req, res) => {
    try {
      const { id } = req.params;
      const { path: relPath, content } = req.body as { path?: string; content?: string };
      if (!relPath) return res.status(400).json({ error: 'Missing file path' });
      const abs = resolveSafeProjectPath(id, relPath);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, typeof content === 'string' ? content : '', 'utf-8');

      // Update project timestamp
      const all = readAllProjectMeta();
      const idx = all.findIndex((p) => p.id === id);
      if (idx !== -1) {
        all[idx].updatedAt = new Date().toISOString();
        all[idx].lastOpenedFile = relPath;
        writeAllProjectMeta(all);
      }

      res.json({ saved: true, path: relPath, size: Buffer.byteLength(content || '', 'utf-8') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/projects/:id/mkdir', (req, res) => {
    try {
      const { id } = req.params;
      const { path: relPath } = req.body as { path?: string };
      if (!relPath) return res.status(400).json({ error: 'Missing directory path' });
      const abs = resolveSafeProjectPath(id, relPath);
      fs.mkdirSync(abs, { recursive: true });
      res.json({ created: relPath });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/projects/:id/rename', (req, res) => {
    try {
      const { id } = req.params;
      const { oldPath, newPath } = req.body as { oldPath?: string; newPath?: string };
      if (!oldPath || !newPath) return res.status(400).json({ error: 'Missing oldPath or newPath' });
      const from = resolveSafeProjectPath(id, oldPath);
      const to = resolveSafeProjectPath(id, newPath);
      if (!fs.existsSync(from)) return res.status(404).json({ error: 'Source not found' });
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.renameSync(from, to);
      res.json({ oldPath, newPath });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/projects/:id/file', (req, res) => {
    try {
      const { id } = req.params;
      const relPath = String(req.query.path || '');
      if (!relPath) return res.status(400).json({ error: 'Missing path parameter' });
      const abs = resolveSafeProjectPath(id, relPath);
      const projectDir = getProjectDir(id);
      if (abs === projectDir) return res.status(400).json({ error: 'Cannot delete project root' });
      if (!fs.existsSync(abs)) return res.status(404).json({ error: 'Path not found' });
      fs.rmSync(abs, { recursive: true, force: true });
      res.json({ deleted: relPath });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/projects/:id/search', (req, res) => {
    try {
      const { id } = req.params;
      const query = String(req.query.q || '').trim();
      if (!query) return res.json({ matches: [] });
      const lower = query.toLowerCase();
      const matches: Array<{ file: string; line: number; text: string }> = [];
      for (const entry of listProjectFiles(id)) {
        if (entry.isDirectory) continue;
        if (entry.size > 512 * 1024) continue;
        try {
          const content = fs.readFileSync(resolveSafeProjectPath(id, entry.path), 'utf-8');
          const lines = content.split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(lower)) {
              matches.push({ file: entry.path, line: i + 1, text: lines[i].trim().slice(0, 180) });
              if (matches.length >= 200) break;
            }
          }
        } catch {
          // ignore binary files
        }
        if (matches.length >= 200) break;
      }
      res.json({ matches });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Real Python & PHP Instant execution endpoints
  app.post('/api/run/python', async (req, res) => {
    try {
      const { projectId, filePath, code, args, timeoutMs, runId } = req.body as {
        projectId?: string;
        filePath?: string;
        code?: string;
        args?: string[];
        timeoutMs?: number;
        runId?: string;
      };
      if (!projectId || !isValidProjectId(projectId)) {
        return res.status(400).json({ error: 'Valid projectId required' });
      }
      const result = await runPythonScript({
        projectId,
        filePath,
        code,
        args: Array.isArray(args) ? args.map(String) : [],
        timeoutMs,
        runId,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/run/python/stop', (req, res) => {
    const { runId } = req.body as { runId?: string };
    const stopped = stopPythonRun(runId);
    res.json({ stopped });
  });

  app.post('/api/run/php', async (req, res) => {
    try {
      const { projectId, filePath, code, timeoutMs } = req.body as {
        projectId?: string;
        filePath?: string;
        code?: string;
        timeoutMs?: number;
      };
      if (!projectId || !isValidProjectId(projectId)) {
        return res.status(400).json({ error: 'Valid projectId required' });
      }
      const result = await runPhpInstant({ projectId, filePath, code, timeoutMs });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Real interactive workspace terminal
  app.post('/api/terminal/exec', async (req, res) => {
    try {
      const { projectId, command, cwd } = req.body as {
        projectId?: string;
        command?: string;
        cwd?: string;
      };
      if (!projectId || !isValidProjectId(projectId)) {
        return res.status(400).json({ error: 'Valid projectId required' });
      }
      const result = await executeTerminalCommand(projectId, String(command || ''), String(cwd || ''));
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // phpMyAdmin-style SQL Database Manager (SQLite 3)
  app.get('/api/db', async (_req, res) => {
    try {
      const data = await listDatabases();
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/db', async (req, res) => {
    try {
      const { name } = req.body as { name?: string };
      await createDatabase(String(name || '').trim());
      res.status(201).json({ created: String(name || '').trim() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/db/:name', (req, res) => {
    try {
      deleteDatabase(req.params.name);
      res.json({ deleted: req.params.name });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/db/:name', async (req, res) => {
    try {
      const info = await inspectDatabase(req.params.name);
      res.json(info);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/db/:name/query', async (req, res) => {
    try {
      const { sql } = req.body as { sql?: string };
      const result = await executeSqlQuery(req.params.name, String(sql || ''));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/db/:name/tables', async (req, res) => {
    try {
      const { tableName, columns } = req.body as {
        tableName?: string;
        columns?: Array<{
          name: string;
          type: string;
          primaryKey?: boolean;
          autoIncrement?: boolean;
          notNull?: boolean;
        }>;
      };
      await createTableVisual(req.params.name, String(tableName || '').trim(), columns || []);
      res.status(201).json({ created: String(tableName || '').trim() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/db/:name/tables/:table', async (req, res) => {
    try {
      await dropTable(req.params.name, req.params.table);
      res.json({ dropped: req.params.table });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/db/:name/tables/:table/rows', async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
      const offset = Math.max(Number(req.query.offset) || 0, 0);
      const data = await getTableRows(req.params.name, req.params.table, limit, offset);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/db/:name/tables/:table/rows', async (req, res) => {
    try {
      const { values } = req.body as { values?: Record<string, string | number | null> };
      const rowid = await insertTableRow(req.params.name, req.params.table, values || {});
      res.status(201).json({ rowid });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/db/:name/tables/:table/rows/:rowid', async (req, res) => {
    try {
      await deleteTableRow(req.params.name, req.params.table, Number(req.params.rowid));
      res.json({ deleted: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/db/:name/export', async (req, res) => {
    try {
      const sql = await exportDatabaseSql(req.params.name);
      res.setHeader('Content-Type', 'application/sql; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}.sql"`);
      res.send(sql);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/db/:name/import', async (req, res) => {
    try {
      const { sql } = req.body as { sql?: string };
      await importDatabaseSql(req.params.name, String(sql || ''));
      res.json({ imported: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Localhost server manager endpoints
  app.get('/api/server/status', (_req, res) => {
    res.json(getServerState());
  });

  app.post('/api/server/start', async (req, res) => {
    try {
      const { projectId, port } = req.body as { projectId?: string; port?: number };
      if (!projectId || !isValidProjectId(projectId)) {
        return res.status(400).json({ error: 'Valid projectId required' });
      }
      const st = await startLocalServer(projectId, port ? Number(port) : undefined);
      res.json(st);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/server/stop', async (_req, res) => {
    const st = await stopLocalServer();
    res.json(st);
  });

  app.post('/api/server/restart', async (req, res) => {
    try {
      const current = getServerState();
      const targetId = (req.body as { projectId?: string })?.projectId || current.projectId;
      const targetPort = (req.body as { port?: number })?.port || current.port;
      if (!targetId) return res.status(400).json({ error: 'No project selected to restart.' });
      const st = await startLocalServer(targetId, targetPort);
      res.json(st);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/server/logs/clear', (_req, res) => {
    clearServerLogs();
    res.json({ cleared: true });
  });

  // Helper to recursively add files into a JSZip archive safely
  const addDirectoryToZip = (
    zip: JSZip,
    rootDir: string,
    relPrefix: string,
    skipNames: Set<string>,
    skipRelPrefixes: string[]
  ) => {
    const absDir = path.join(rootDir, relPrefix);
    if (!fs.existsSync(absDir)) return;
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    for (const entry of entries) {
      if (skipNames.has(entry.name)) continue;
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (skipRelPrefixes.some((p) => relPath === p || relPath.startsWith(`${p}/`))) continue;
      const fullPath = path.join(rootDir, relPath);
      if (entry.isDirectory()) {
        addDirectoryToZip(zip, rootDir, relPath, skipNames, skipRelPrefixes);
      } else if (entry.isFile()) {
        zip.file(relPath, fs.readFileSync(fullPath));
      }
    }
  };

  // Complete Android Studio project ZIP (includes prebuilt app/src/main/assets/www/)
  app.get('/api/android/export-zip', async (_req, res) => {
    try {
      const rootDir = process.cwd();
      const zip = new JSZip();
      const rootFiles = [
        'settings.gradle.kts',
        'build.gradle.kts',
        'gradle.properties',
        'apk/README.md',
        '.github/workflows/build-apk.yml',
      ];
      for (const rel of rootFiles) {
        const full = path.join(rootDir, rel);
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          zip.file(rel, fs.readFileSync(full));
        }
      }
      addDirectoryToZip(
        zip,
        rootDir,
        'app',
        new Set(['build', '.gradle', '.DS_Store']),
        ['app/src/main/assets/www/assets/aistudio']
      );
      const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="code-dev-android-studio.zip"');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Full project source ZIP (Web IDE + Express backend + Android Studio project + assets)
  app.get('/api/project/export-zip', async (_req, res) => {
    try {
      const rootDir = process.cwd();
      const zip = new JSZip();
      addDirectoryToZip(
        zip,
        rootDir,
        '',
        new Set(['node_modules', 'dist', '.git', '.gradle', 'build', '.DS_Store', '.codedev-workspace', 'server.mjs', 'coverage']),
        ['public/assets/aistudio', 'app/src/main/assets/www/assets/aistudio']
      );
      const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="code-dev-full-project.zip"');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Live preview route for HTML/CSS/JS AND real PHP execution (handles GET & POST, relative links, sessions)
  app.all('/preview/:projectId/*', async (req, res) => {
    try {
      const projectId = req.params.projectId;
      if (!isValidProjectId(projectId)) return res.status(400).send('Invalid project ID');
      const subPath = (req.params as Record<string, string>)[0] || '';
      const qIdx = req.originalUrl.indexOf('?');
      const query = qIdx !== -1 ? req.originalUrl.slice(qIdx) : '';
      const requestUri = `/${subPath}${query}`;

      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers[k.toLowerCase()] = v;
        else if (Array.isArray(v)) headers[k.toLowerCase()] = v.join('; ');
      }

      let bodyBuf: Buffer = Buffer.alloc(0);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (Buffer.isBuffer(req.body)) {
          bodyBuf = req.body;
        } else if (req.headers['content-type']?.includes('application/x-www-form-urlencoded') && req.body && typeof req.body === 'object') {
          bodyBuf = Buffer.from(new URLSearchParams(req.body as Record<string, string>).toString());
        } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
          bodyBuf = Buffer.from(JSON.stringify(req.body));
        }
      }

      const srvState = getServerState();
      const result = await handleProjectHttpRequest({
        projectId,
        method: req.method,
        requestUri,
        headers,
        body: bodyBuf,
        serverPort: srvState.running ? srvState.port : 8080,
      });

      if (srvState.running && srvState.projectId === projectId) {
        recordProxyRequest(req.method, requestUri, result.statusCode, result.durationMs, result.stderr);
      }

      let outBody: Buffer = result.body;
      const ct = result.headers['content-type'] || '';
      // Inject console & error bridge into HTML responses for the IDE Preview Debugger
      if (ct.includes('text/html')) {
        const html = outBody.toString('utf-8');
        const bridge = `<script>(function(){const send=(level,args)=>{try{parent.postMessage({source:'codedev-preview',level,message:args.map(a=>{if(typeof a==='object'){try{return JSON.stringify(a);}catch{return String(a);}}return String(a);}).join(' ')},'*');}catch{}};const oLog=console.log,oWarn=console.warn,oErr=console.error;console.log=function(...a){send('log',a);oLog.apply(console,a);};console.warn=function(...a){send('warn',a);oWarn.apply(console,a);};console.error=function(...a){send('error',a);oErr.apply(console,a);};window.addEventListener('error',function(e){send('error',[e.message+' (line '+e.lineno+')']);});window.addEventListener('unhandledrejection',function(e){send('error',['Unhandled rejection: '+(e.reason&&e.reason.message?e.reason.message:e.reason)]);});})();</script>`;
        if (html.includes('</head>')) {
          outBody = Buffer.from(html.replace('</head>', `${bridge}</head>`));
        } else {
          outBody = Buffer.from(`${bridge}${html}`);
        }
      }

      for (const [k, v] of Object.entries(result.headers)) {
        if (k === 'content-length' || k === 'transfer-encoding' || k === 'x-frame-options') continue;
        res.setHeader(k, v);
      }
      res.status(result.statusCode).send(outBody);
    } catch (err) {
      res.status(500).send(`Preview error: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  app.get('/preview/:projectId', (req, res) => {
    res.redirect(`/preview/${req.params.projectId}/`);
  });

  // Mount Vite middleware in dev, static dist in prod
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Code Dev server listening on http://localhost:${PORT}`);
  });

  const cleanup = async () => {
    stopPythonRun();
    await stopLocalServer();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', cleanup);
  process.on('SIGINT', cleanup);
}

bootstrap().catch((err) => {
  console.error('Failed to start Code Dev server:', err);
  process.exit(1);
});
