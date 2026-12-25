// server.ts
import express from "express";
import fs6 from "fs";
import path6 from "path";
import JSZip from "jszip";
import { createServer as createViteServer } from "vite";

// server/workspace.ts
import path from "path";
import fs from "fs";
var WORKSPACE_ROOT = path.resolve(process.cwd(), ".codedev-workspace");
var META_FILE = path.join(WORKSPACE_ROOT, ".projects-meta.json");
function ensureWorkspaceRoot() {
  if (!fs.existsSync(WORKSPACE_ROOT)) {
    fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
  }
}
function isValidProjectId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}
function getProjectDir(projectId) {
  if (!isValidProjectId(projectId)) {
    throw new Error("Invalid project ID");
  }
  const resolved = path.resolve(WORKSPACE_ROOT, projectId);
  if (!resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error("Project path escapes workspace root");
  }
  return resolved;
}
function resolveSafeProjectPath(projectId, relPath) {
  const projectDir = getProjectDir(projectId);
  const cleaned = (relPath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const resolved = path.resolve(projectDir, cleaned);
  if (resolved !== projectDir && !resolved.startsWith(projectDir + path.sep)) {
    throw new Error("Access denied: path escapes project directory");
  }
  return resolved;
}
function readAllProjectMeta() {
  ensureWorkspaceRoot();
  if (!fs.existsSync(META_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(META_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function writeAllProjectMeta(projects) {
  ensureWorkspaceRoot();
  fs.writeFileSync(META_FILE, JSON.stringify(projects, null, 2), "utf-8");
}
function listProjectFiles(projectId) {
  const projectDir = getProjectDir(projectId);
  if (!fs.existsSync(projectDir)) return [];
  const results = [];
  const walk = (dir, relPrefix) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });
    for (const entry of entries) {
      if (entry.name.startsWith(".codedev-")) continue;
      const fullPath = path.join(dir, entry.name);
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const stat = fs.statSync(fullPath);
      results.push({
        path: relPath,
        name: entry.name,
        isDirectory: entry.isDirectory(),
        size: entry.isDirectory() ? 0 : stat.size,
        modifiedAt: stat.mtime.toISOString()
      });
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      }
    }
  };
  walk(projectDir, "");
  return results;
}
function getDirectorySize(dir) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += getDirectorySize(full);
    } else {
      try {
        total += fs.statSync(full).size;
      } catch {
      }
    }
  }
  return total;
}
function getTemplateFiles(type, projectName) {
  if (type === "html") {
    return {
      "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(projectName)}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <p class="eyebrow">HTML \xB7 CSS \xB7 JavaScript</p>
    <h1>${escapeHtmlText(projectName)}</h1>
    <p class="lead">Built locally with Code Dev. Edit <code>index.html</code>, <code>style.css</code>, or <code>script.js</code> and reload preview.</p>
    <div class="actions">
      <button id="counterBtn" type="button">Clicks: 0</button>
      <a class="link-btn" href="about.html">Open about.html</a>
    </div>
    <p id="status" class="status">Ready</p>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
      "about.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>About \u2014 ${escapeHtmlText(projectName)}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <p class="eyebrow">Multi-Page Local Navigation</p>
    <h1>About this project</h1>
    <p class="lead">Relative links between HTML pages work seamlessly inside the Code Dev preview WebView and localhost server.</p>
    <div class="actions">
      <a class="link-btn primary" href="index.html">Back to index.html</a>
    </div>
  </main>
</body>
</html>
`,
      "style.css": `:root {
  color-scheme: light dark;
  --bg: #f4f6fa;
  --surface: #ffffff;
  --text: #1a1c20;
  --muted: #5f6672;
  --accent: #1b5cf0;
  --border: #e2e7ef;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0e1117;
    --surface: #161b22;
    --text: #e6ecf5;
    --muted: #98a2b3;
    --accent: #6c9bff;
    --border: #28313e;
  }
}

* { box-sizing: border-box; }

body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  font-family: system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
}

.card {
  width: 100%;
  max-width: 520px;
  padding: 32px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 24px;
}

.eyebrow {
  margin: 0 0 10px;
  font-size: 13px;
  color: var(--muted);
}

h1 {
  margin: 0 0 12px;
  font-size: 28px;
  letter-spacing: -0.02em;
}

.lead {
  margin: 0 0 24px;
  line-height: 1.6;
  color: var(--muted);
}

code {
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--bg);
  font-size: 0.9em;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

button, .link-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--accent);
  color: #fff;
  font: inherit;
  font-weight: 600;
  padding: 10px 18px;
  border-radius: 12px;
  cursor: pointer;
  text-decoration: none;
  transition: opacity 0.15s ease;
}

.link-btn:not(.primary) {
  background: transparent;
  color: var(--text);
}

button:hover, .link-btn:hover { opacity: 0.88; }

.status {
  margin: 18px 0 0;
  font-size: 13px;
  color: var(--muted);
}
`,
      "script.js": `let count = 0;
const btn = document.getElementById('counterBtn');
const statusEl = document.getElementById('status');

if (btn && statusEl) {
  console.log('Code Dev HTML/JS preview initialized');
  btn.addEventListener('click', () => {
    count += 1;
    btn.textContent = \`Clicks: \${count}\`;
    statusEl.textContent = \`Last clicked at \${new Date().toLocaleTimeString()}\`;
    console.log('Button clicked:', count);
  });
}
`
    };
  }
  if (type === "php") {
    return {
      "index.php": `<?php
session_start();
if (!isset($_SESSION['visits'])) {
    $_SESSION['visits'] = 0;
}
$_SESSION['visits']++;

$name = isset($_GET['name']) && trim($_GET['name']) !== ''
    ? htmlspecialchars(trim($_GET['name']), ENT_QUOTES, 'UTF-8')
    : 'Code Dev';
$submitted = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['note'])) {
    $submitted = htmlspecialchars(trim($_POST['note']), ENT_QUOTES, 'UTF-8');
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><?= $name ?> \u2014 PHP Site</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <p class="eyebrow">PHP <?= PHP_VERSION ?> \xB7 Visits: <?= $_SESSION['visits'] ?></p>
    <h1>Welcome to <?= $name ?></h1>
    <p class="lead">Result: <strong><?= 100 + 200 ?></strong> \xB7 Server time: <?= date('Y-m-d H:i:s') ?></p>

    <form method="POST" class="form">
      <input type="text" name="note" placeholder="Send a real POST request..." />
      <button type="submit">Submit POST</button>
    </form>

    <?php if ($submitted !== ''): ?>
      <p class="result">POST received: <strong><?= $submitted ?></strong></p>
    <?php endif; ?>

    <nav class="links">
      <a href="?name=Android+Dev">Test GET (?name=Android Dev)</a>
      <a href="instant.php">View instant.php</a>
    </nav>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
      "instant.php": `<?php
$name = "Code Dev";
echo "Code Dev PHP Instant Test\\n";
echo "Welcome to " . $name . "\\n";
echo (100 + 200) . "\\n";
echo "PHP Version: " . PHP_VERSION . "\\n";
?>
`,
      "style.css": `:root {
  --bg: #f4f6fa;
  --surface: #ffffff;
  --ink: #1a1c20;
  --muted: #5f6672;
  --accent: #1b5cf0;
  --border: #dfe5ef;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  font-family: system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--ink);
}
.card {
  width: 100%;
  max-width: 540px;
  padding: 32px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 24px;
}
.eyebrow { margin: 0 0 8px; font-size: 13px; color: var(--muted); }
h1 { margin: 0 0 10px; font-size: 28px; }
.lead { margin: 0 0 20px; color: var(--muted); }
.form { display: flex; gap: 10px; margin-bottom: 16px; }
input {
  flex: 1;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  font: inherit;
}
button {
  padding: 10px 18px;
  border: none;
  border-radius: 12px;
  background: var(--accent);
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.result {
  padding: 12px 14px;
  border-radius: 12px;
  background: #edf3ff;
  color: #1640a8;
  font-size: 14px;
}
.links {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: 20px;
  font-size: 14px;
}
a { color: var(--accent); text-decoration: none; font-weight: 500; }
a:hover { text-decoration: underline; }
`,
      "script.js": `console.log('PHP Localhost site loaded cleanly.');
`
    };
  }
  if (type === "python") {
    return {
      "main.py": `import datetime
import json
import math
import sys
from helpers import greet

def main():
    print("Code Dev Python Test")
    print(100 + 200)
    print(greet("Developer"))

    summary = {
        "python": sys.version.split()[0],
        "sqrt_144": math.sqrt(144),
        "timestamp": datetime.datetime.now().isoformat(timespec="seconds"),
    }
    print(json.dumps(summary, indent=2))

if __name__ == "__main__":
    main()
`,
      "helpers.py": `def greet(name: str) -> str:
    return f"Hello from local module helpers.py, {name}!"
`,
      "requirements.txt": `# Python standard library runs offline with zero installs.
# For Android builds with Chaquopy, add verified packages to build.gradle.kts:
#   chaquopy { defaultConfig { pip { install("requests") } } }
`,
      "README.md": `# ${projectName}

A local Python 3 project created with Code Dev.

## Files
- \`main.py\` \u2014 Entry point importing local module \`helpers.py\`
- \`helpers.py\` \u2014 Local Python helper module
- \`requirements.txt\` \u2014 Dependency notes
`
    };
  }
  return {
    "README.md": `# ${projectName}

Empty workspace ready for your files.
`
  };
}
function escapeHtmlText(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function createProjectOnDisk(name, type, description, customFiles) {
  ensureWorkspaceRoot();
  const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "project";
  let id = baseSlug;
  let counter = 1;
  while (fs.existsSync(path.join(WORKSPACE_ROOT, id))) {
    counter += 1;
    id = `${baseSlug}-${counter}`;
  }
  const projectDir = getProjectDir(id);
  fs.mkdirSync(projectDir, { recursive: true });
  const files = customFiles ?? getTemplateFiles(type, name);
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = resolveSafeProjectPath(id, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, "utf-8");
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const fileKeys = Object.keys(files);
  const entryFile = customFiles ? fileKeys[0] || "untitled.txt" : type === "html" ? "index.html" : type === "php" ? "index.php" : type === "python" ? "main.py" : fileKeys[0] || "README.md";
  const meta = {
    id,
    name: name.trim() || "Untitled Project",
    type,
    description: description || (customFiles && fileKeys.length === 1 ? `Single file workspace (${fileKeys[0]})` : type === "html" ? "HTML, CSS, and JavaScript web project" : type === "php" ? "PHP 8.3 dynamic website & instant script" : type === "python" ? "Python 3 local script with module imports" : "Empty workspace"),
    createdAt: now,
    updatedAt: now,
    entryFile,
    lastOpenedFile: entryFile
  };
  const all = readAllProjectMeta();
  all.unshift(meta);
  writeAllProjectMeta(all);
  return meta;
}
function seedDefaultProjectsIfEmpty() {
  ensureWorkspaceRoot();
  const existing = readAllProjectMeta();
  if (existing.length > 0) return;
  createProjectOnDisk(
    "Pixel Web Demo",
    "html",
    "Multi-page HTML, CSS, and JavaScript starter with responsive styling."
  );
  createProjectOnDisk(
    "PHP Local Site",
    "php",
    "Real PHP 8.3 site with sessions, GET/POST handling, and instant mode test."
  );
  createProjectOnDisk(
    "Python Starter",
    "python",
    "Python 3.11 script demonstrating local module imports and standard library."
  );
}

// server/runtimeEngines.ts
import { spawn } from "child_process";
import fs2 from "fs";
import path2 from "path";
import { loadNodeRuntime } from "@php-wasm/node";
import { PHP } from "@php-wasm/universal";
var MAX_OUTPUT_BYTES = 256 * 1024;
var activePythonProcesses = /* @__PURE__ */ new Map();
var phpProcessCounter = 1;
var cachedPythonVersion = null;
var cachedPhpVersion = null;
async function getPythonVersion() {
  if (cachedPythonVersion) return cachedPythonVersion;
  return new Promise((resolve) => {
    const proc = spawn("/usr/bin/python3", ["--version"], { shell: false });
    let out = "";
    proc.stdout.on("data", (d) => out += d.toString());
    proc.stderr.on("data", (d) => out += d.toString());
    proc.on("close", () => {
      cachedPythonVersion = out.trim().replace(/^Python\s+/i, "") || "Unavailable";
      resolve(cachedPythonVersion);
    });
    proc.on("error", () => {
      cachedPythonVersion = "Unavailable";
      resolve(cachedPythonVersion);
    });
  });
}
async function getPhpVersion() {
  if (cachedPhpVersion) return cachedPhpVersion;
  try {
    const php = await createPhpInstance();
    const res = await php.run({ code: "<?php echo PHP_VERSION; ?>" });
    cachedPhpVersion = res.text.trim() || "8.3";
    return cachedPhpVersion;
  } catch {
    return "Unavailable";
  }
}
async function createPhpInstance() {
  const id = phpProcessCounter++;
  const asyncifyDir = path2.resolve(process.cwd(), "node_modules/@php-wasm/node-8-3/asyncify");
  const runtime = await loadNodeRuntime("8.3", {
    emscriptenOptions: {
      processId: id,
      locateFile: (file) => {
        if (file.endsWith(".wasm") && !file.includes("/")) {
          const nested = path2.join(asyncifyDir, "8_3_37", file);
          if (fs2.existsSync(nested)) return nested;
        }
        const direct = path2.join(asyncifyDir, file);
        if (fs2.existsSync(direct)) return direct;
        return file;
      }
    }
  });
  return new PHP(runtime);
}
function runPythonScript(opts) {
  const start = Date.now();
  const projectDir = getProjectDir(opts.projectId);
  const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? 1e4, 1e3), 3e4);
  const runId = opts.runId || `py-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  let spawnArgs;
  if (opts.code !== void 0) {
    spawnArgs = ["-B", "-c", opts.code, ...opts.args ?? []];
  } else {
    const target = resolveSafeProjectPath(opts.projectId, opts.filePath || "main.py");
    if (!fs2.existsSync(target) || fs2.statSync(target).isDirectory()) {
      return Promise.resolve({
        engine: "python",
        stdout: "",
        stderr: `File not found: ${opts.filePath || "main.py"}`,
        exitCode: 1,
        durationMs: Date.now() - start,
        timedOut: false,
        cancelled: false,
        runId
      });
    }
    spawnArgs = ["-B", target, ...opts.args ?? []];
  }
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let cancelled = false;
    let settled = false;
    const proc = spawn("/usr/bin/python3", spawnArgs, {
      cwd: projectDir,
      shell: false,
      env: {
        PATH: "/usr/bin:/bin",
        HOME: projectDir,
        PYTHONDONTWRITEBYTECODE: "1",
        PYTHONUNBUFFERED: "1",
        PYTHONNOUSERSITE: "1",
        LANG: "C.UTF-8"
      }
    });
    activePythonProcesses.set(runId, proc);
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, timeoutMs);
    const finish = (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activePythonProcesses.delete(runId);
      resolve({
        engine: "python",
        stdout,
        stderr,
        exitCode,
        durationMs: Date.now() - start,
        timedOut,
        cancelled,
        runId
      });
    };
    proc.stdout.on("data", (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString("utf-8");
        if (stdout.length >= MAX_OUTPUT_BYTES) {
          stdout = stdout.slice(0, MAX_OUTPUT_BYTES) + "\n[Output truncated at 256 KB]";
          proc.kill("SIGTERM");
        }
      }
    });
    proc.stderr.on("data", (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString("utf-8");
        if (stderr.length >= MAX_OUTPUT_BYTES) {
          stderr = stderr.slice(0, MAX_OUTPUT_BYTES) + "\n[Error output truncated at 256 KB]";
          proc.kill("SIGTERM");
        }
      }
    });
    proc.on("close", (code, signal) => {
      if (signal === "SIGKILL" && !timedOut) cancelled = true;
      if (signal === "SIGTERM" && !timedOut) cancelled = true;
      finish(code);
    });
    proc.on("error", (err) => {
      stderr += err.message;
      finish(1);
    });
  });
}
function stopPythonRun(runId) {
  let stopped = 0;
  if (runId) {
    const proc = activePythonProcesses.get(runId);
    if (proc) {
      proc.kill("SIGKILL");
      activePythonProcesses.delete(runId);
      stopped += 1;
    }
    return stopped;
  }
  for (const [id, proc] of activePythonProcesses.entries()) {
    proc.kill("SIGKILL");
    activePythonProcesses.delete(id);
    stopped += 1;
  }
  return stopped;
}
function syncProjectToPhpVfs(php, projectId, mountPath = "/workspace") {
  const projectDir = getProjectDir(projectId);
  if (!php.fileExists(mountPath)) {
    php.mkdirTree(mountPath);
  }
  const walk = (diskDir, vfsDir) => {
    const entries = fs2.readdirSync(diskDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".codedev-")) continue;
      const diskPath = path2.join(diskDir, entry.name);
      const vfsPath = `${vfsDir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!php.fileExists(vfsPath)) php.mkdirTree(vfsPath);
        walk(diskPath, vfsPath);
      } else {
        const buf = fs2.readFileSync(diskPath);
        php.writeFile(vfsPath, new Uint8Array(buf));
      }
    }
  };
  walk(projectDir, mountPath);
}
function syncPhpVfsBackToProject(php, projectId, mountPath = "/workspace") {
  const projectDir = getProjectDir(projectId);
  const walk = (vfsDir, diskDir) => {
    let entries = [];
    try {
      entries = php.listFiles(vfsDir);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === "." || name === ".." || name.startsWith(".codedev-")) continue;
      const vfsPath = `${vfsDir}/${name}`;
      const diskPath = resolveSafeProjectPath(projectId, path2.relative(projectDir, path2.join(diskDir, name)));
      if (php.isDir(vfsPath)) {
        if (!fs2.existsSync(diskPath)) fs2.mkdirSync(diskPath, { recursive: true });
        walk(vfsPath, diskPath);
      } else {
        try {
          const data = php.readFileAsBuffer(vfsPath);
          fs2.mkdirSync(path2.dirname(diskPath), { recursive: true });
          fs2.writeFileSync(diskPath, data);
        } catch {
        }
      }
    }
  };
  walk(mountPath, projectDir);
}
async function runPhpInstant(opts) {
  const start = Date.now();
  const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? 1e4, 1e3), 3e4);
  const mountPath = "/workspace";
  let php;
  try {
    php = await createPhpInstance();
  } catch (err) {
    return {
      engine: "php",
      stdout: "",
      stderr: `Failed to initialize PHP 8.3 WebAssembly runtime: ${err instanceof Error ? err.message : String(err)}`,
      exitCode: 1,
      durationMs: Date.now() - start,
      timedOut: false,
      cancelled: false
    };
  }
  try {
    syncProjectToPhpVfs(php, opts.projectId, mountPath);
    php.chdir(mountPath);
    const runPromise = (async () => {
      if (opts.code !== void 0) {
        return php.run({
          code: opts.code
        });
      }
      const rel = (opts.filePath || "index.php").replace(/^\/+/, "");
      const diskPath = resolveSafeProjectPath(opts.projectId, rel);
      if (!fs2.existsSync(diskPath) || fs2.statSync(diskPath).isDirectory()) {
        throw new Error(`File not found: ${rel}`);
      }
      php.chdir(path2.posix.dirname(`${mountPath}/${rel}`));
      return php.run({
        scriptPath: `${mountPath}/${rel}`
      });
    })();
    let timedOut = false;
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        timedOut = true;
        reject(new Error(`PHP execution timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });
    const response = await Promise.race([runPromise, timeoutPromise]);
    syncPhpVfsBackToProject(php, opts.projectId, mountPath);
    return {
      engine: "php",
      stdout: response.text.slice(0, MAX_OUTPUT_BYTES),
      stderr: (response.errors || "").slice(0, MAX_OUTPUT_BYTES),
      exitCode: response.exitCode,
      durationMs: Date.now() - start,
      timedOut,
      cancelled: false
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      engine: "php",
      stdout: "",
      stderr: msg,
      exitCode: 1,
      durationMs: Date.now() - start,
      timedOut: msg.includes("timed out"),
      cancelled: false
    };
  }
}
async function executePhpHttpRequest(opts) {
  const start = Date.now();
  const mountPath = "/workspace";
  const sessionDir = "/tmp/php-sessions";
  const php = await createPhpInstance();
  syncProjectToPhpVfs(php, opts.projectId, mountPath);
  if (!php.fileExists(sessionDir)) php.mkdirTree(sessionDir);
  const diskSessionDir = path2.join(getProjectDir(opts.projectId), ".codedev-sessions");
  if (!fs2.existsSync(diskSessionDir)) fs2.mkdirSync(diskSessionDir, { recursive: true });
  for (const fname of fs2.readdirSync(diskSessionDir)) {
    try {
      const content = fs2.readFileSync(path2.join(diskSessionDir, fname));
      php.writeFile(`${sessionDir}/${fname}`, new Uint8Array(content));
    } catch {
    }
  }
  php.chdir(mountPath);
  const scriptVfsPath = `${mountPath}/${opts.scriptRelPath.replace(/^\/+/, "")}`;
  const reqHeaders = {
    ...opts.headers,
    host: `127.0.0.1:${opts.serverPort}`
  };
  const parsedUrl = new URL(`http://127.0.0.1:${opts.serverPort}${opts.requestUri}`);
  const requestUriWithScript = `${parsedUrl.pathname.endsWith(".php") ? parsedUrl.pathname : "/" + opts.scriptRelPath.replace(/^\/+/, "")}${parsedUrl.search}`;
  const response = await php.run({
    method: opts.method.toUpperCase(),
    relativeUri: requestUriWithScript,
    scriptPath: scriptVfsPath,
    headers: reqHeaders,
    body: opts.body.length > 0 ? new Uint8Array(opts.body) : void 0,
    $_SERVER: {
      DOCUMENT_ROOT: mountPath,
      SCRIPT_FILENAME: scriptVfsPath,
      REQUEST_URI: opts.requestUri,
      SERVER_NAME: "127.0.0.1",
      SERVER_PORT: String(opts.serverPort)
    }
  });
  try {
    const sessFiles = php.listFiles(sessionDir);
    for (const fname of sessFiles) {
      if (fname === "." || fname === ".." || !fname.startsWith("sess_")) continue;
      const buf = php.readFileAsBuffer(`${sessionDir}/${fname}`);
      fs2.writeFileSync(path2.join(diskSessionDir, fname), buf);
    }
  } catch {
  }
  const outHeaders = {};
  for (const [k, v] of Object.entries(response.headers || {})) {
    if (Array.isArray(v)) {
      outHeaders[k.toLowerCase()] = v.join("; ");
    } else if (v !== void 0) {
      outHeaders[k.toLowerCase()] = String(v);
    }
  }
  if (!outHeaders["content-type"]) {
    outHeaders["content-type"] = "text/html; charset=UTF-8";
  }
  return {
    statusCode: response.httpStatusCode || 200,
    headers: outHeaders,
    body: Buffer.from(response.bytes),
    stderr: response.errors || "",
    durationMs: Date.now() - start
  };
}
async function getPythonPackages() {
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
    const proc = spawn("/usr/bin/python3", ["-c", script], { shell: false });
    let out = "";
    proc.stdout.on("data", (d) => out += d.toString());
    proc.on("close", () => {
      try {
        const parsed = JSON.parse(out);
        resolve({
          pythonVersion: version,
          pipAvailable: false,
          stdlibModules: Array.isArray(parsed.stdlib) ? parsed.stdlib : [],
          installedPackages: Array.isArray(parsed.installed) ? parsed.installed : []
        });
      } catch {
        resolve({
          pythonVersion: version,
          pipAvailable: false,
          stdlibModules: [],
          installedPackages: []
        });
      }
    });
    proc.on("error", () => {
      resolve({
        pythonVersion: version,
        pipAvailable: false,
        stdlibModules: [],
        installedPackages: []
      });
    });
  });
}

// server/terminalEngine.ts
import fs3 from "fs";
import path3 from "path";
function tokenizeCommand(input) {
  const tokens = [];
  let cur = "";
  let quote = null;
  let escaping = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaping) {
      cur += ch;
      escaping = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escaping = true;
      continue;
    }
    if ((ch === '"' || ch === "'") && quote === null) {
      quote = ch;
      continue;
    }
    if (ch === quote) {
      quote = null;
      continue;
    }
    if (!quote && /\s/.test(ch)) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = "";
      }
      continue;
    }
    if (!quote && (ch === "|" || ch === ">")) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = "";
      }
      if (ch === ">" && input[i + 1] === ">") {
        tokens.push(">>");
        i++;
      } else {
        tokens.push(ch);
      }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}
function splitChainedCommands(input) {
  const parts = [];
  let cur = "";
  let quote = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if ((ch === '"' || ch === "'") && input[i - 1] !== "\\") {
      quote = quote === ch ? null : quote === null ? ch : quote;
    }
    if (!quote && ch === "&" && input[i + 1] === "&") {
      parts.push({ cmd: cur.trim(), op: "&&" });
      cur = "";
      i++;
      continue;
    }
    if (!quote && ch === ";") {
      parts.push({ cmd: cur.trim(), op: ";" });
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim().length > 0) {
    parts.push({ cmd: cur.trim(), op: null });
  }
  return parts;
}
function normalizeRelCwd(rel) {
  const posix = path3.posix.normalize("/" + (rel || "").replace(/\\/g, "/")).replace(/^\/+/, "");
  return posix === "." ? "" : posix;
}
function joinAndResolve(projectId, relCwd, target) {
  const projectDir = getProjectDir(projectId);
  const raw = target.startsWith("/") ? target : path3.posix.join("/", relCwd, target);
  const normalizedRel = normalizeRelCwd(raw);
  const abs = resolveSafeProjectPath(projectId, normalizedRel);
  if (abs !== projectDir && !abs.startsWith(projectDir + path3.sep)) {
    throw new Error(`Permission denied: cannot access outside project workspace`);
  }
  return { abs, rel: normalizedRel };
}
async function executeTerminalCommand(projectId, commandLine, currentRelCwd) {
  let cwd = normalizeRelCwd(currentRelCwd);
  const chains = splitChainedCommands(commandLine);
  let totalOut = "";
  let totalErr = "";
  let exitCode = 0;
  let shouldClear = false;
  for (const chain of chains) {
    if (!chain.cmd) continue;
    const res = await runSingleLineWithPipes(projectId, chain.cmd, cwd);
    cwd = res.cwd;
    if (res.clear) {
      shouldClear = true;
      totalOut = "";
      totalErr = "";
    } else {
      if (res.stdout) totalOut += res.stdout;
      if (res.stderr) totalErr += res.stderr;
    }
    exitCode = res.exitCode;
    if (chain.op === "&&" && exitCode !== 0) break;
  }
  return {
    stdout: totalOut,
    stderr: totalErr,
    cwd,
    clear: shouldClear,
    exitCode
  };
}
async function runSingleLineWithPipes(projectId, line, cwd) {
  const tokens = tokenizeCommand(line);
  if (tokens.length === 0) return { stdout: "", stderr: "", cwd, exitCode: 0 };
  let redirectMode = null;
  let redirectTarget = null;
  const pipeSegments = [];
  let curSeg = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "|") {
      pipeSegments.push(curSeg);
      curSeg = [];
    } else if (t === ">" || t === ">>") {
      redirectMode = t === ">>" ? "append" : "write";
      redirectTarget = tokens[i + 1] || null;
      break;
    } else {
      curSeg.push(t);
    }
  }
  if (curSeg.length > 0) pipeSegments.push(curSeg);
  let stdin = "";
  let lastRes = { stdout: "", stderr: "", cwd, exitCode: 0 };
  for (const seg of pipeSegments) {
    lastRes = await runBuiltin(projectId, seg, lastRes.cwd, stdin);
    stdin = lastRes.stdout;
  }
  if (redirectMode && redirectTarget) {
    try {
      const { abs } = joinAndResolve(projectId, lastRes.cwd, redirectTarget);
      fs3.mkdirSync(path3.dirname(abs), { recursive: true });
      if (redirectMode === "append") {
        fs3.appendFileSync(abs, lastRes.stdout, "utf-8");
      } else {
        fs3.writeFileSync(abs, lastRes.stdout, "utf-8");
      }
      lastRes.stdout = "";
    } catch (err) {
      lastRes.stderr += `${err instanceof Error ? err.message : String(err)}
`;
      lastRes.exitCode = 1;
    }
  }
  return lastRes;
}
async function runBuiltin(projectId, argv, cwd, stdin) {
  const cmd = argv[0];
  const args = argv.slice(1);
  const projectDir = getProjectDir(projectId);
  const ok = (stdout = "", nextCwd = cwd) => ({
    stdout,
    stderr: "",
    cwd: nextCwd,
    exitCode: 0
  });
  const fail = (msg, code = 1) => ({
    stdout: "",
    stderr: msg.endsWith("\n") ? msg : `${msg}
`,
    cwd,
    exitCode: code
  });
  try {
    switch (cmd) {
      case "clear":
        return { stdout: "", stderr: "", cwd, clear: true, exitCode: 0 };
      case "help":
        return ok(
          [
            "Code Dev Workspace Shell \u2014 Real filesystem & runtime commands:",
            "  Files:   pwd, ls [-la], cd <dir>, mkdir [-p] <dir>, touch <file>, cat <file>",
            "           echo <text>, cp <src> <dst>, mv <src> <dst>, rm [-r] <target>",
            "  Search:  find [path], grep <pattern> <file>, head [-n N], tail [-n N]",
            "  System:  clear, whoami, date, env, which <cmd>, help",
            "  Runners: python <file.py> | python3 <file.py> | php <file.php>",
            "  Shell:   Supports quoting, pipes (|), redirection (> / >>), chaining (&& / ;)",
            "  Note:    This is the isolated Code Dev app shell (no root / no arbitrary OS binaries).",
            ""
          ].join("\n")
        );
      case "pwd":
        return ok(`/workspace${cwd ? "/" + cwd : ""}
`);
      case "whoami":
        return ok("codedev\n");
      case "date":
        return ok(`${(/* @__PURE__ */ new Date()).toString()}
`);
      case "env":
        return ok(
          [
            `USER=codedev`,
            `HOME=/workspace`,
            `PWD=/workspace${cwd ? "/" + cwd : ""}`,
            `PROJECT_ID=${projectId}`,
            `SHELL=/codedev/shell`,
            `LANG=C.UTF-8`,
            `MODE=isolated-workspace`,
            ""
          ].join("\n")
        );
      case "which": {
        const target = args[0];
        if (!target) return fail("which: missing command argument");
        const map = {
          python: "/usr/bin/python3",
          python3: "/usr/bin/python3",
          php: "embedded://php-wasm/8.3",
          pwd: "shell builtin",
          ls: "shell builtin",
          cd: "shell builtin",
          mkdir: "shell builtin",
          touch: "shell builtin",
          cat: "shell builtin",
          echo: "shell builtin",
          cp: "shell builtin",
          mv: "shell builtin",
          rm: "shell builtin",
          find: "shell builtin",
          grep: "shell builtin",
          head: "shell builtin",
          tail: "shell builtin",
          clear: "shell builtin"
        };
        if (map[target]) return ok(`${map[target]}
`);
        return fail(`${target} not found`);
      }
      case "echo":
        return ok(`${args.join(" ")}
`);
      case "cd": {
        const target = args[0] || "/";
        const resolved = joinAndResolve(projectId, cwd, target);
        if (!fs3.existsSync(resolved.abs)) return fail(`cd: ${target}: No such file or directory`);
        if (!fs3.statSync(resolved.abs).isDirectory()) return fail(`cd: ${target}: Not a directory`);
        return ok("", resolved.rel);
      }
      case "ls": {
        const flags = args.filter((a) => a.startsWith("-")).join("");
        const targetArg = args.find((a) => !a.startsWith("-")) || ".";
        const showAll = flags.includes("a");
        const longFmt = flags.includes("l");
        const { abs } = joinAndResolve(projectId, cwd, targetArg);
        if (!fs3.existsSync(abs)) return fail(`ls: cannot access '${targetArg}': No such file or directory`);
        const st = fs3.statSync(abs);
        if (!st.isDirectory()) {
          return ok(longFmt ? `-rw-r--r-- ${String(st.size).padStart(7)} ${path3.basename(abs)}
` : `${path3.basename(abs)}
`);
        }
        const entries = fs3.readdirSync(abs, { withFileTypes: true }).filter((e) => showAll || !e.name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name));
        if (longFmt) {
          const lines = entries.map((e) => {
            const est = fs3.statSync(path3.join(abs, e.name));
            const perm = e.isDirectory() ? "drwxr-xr-x" : "-rw-r--r--";
            const dt = est.mtime.toISOString().slice(0, 16).replace("T", " ");
            return `${perm} ${String(est.size).padStart(8)} ${dt} ${e.name}${e.isDirectory() ? "/" : ""}`;
          });
          return ok(lines.length ? lines.join("\n") + "\n" : "");
        }
        return ok(
          entries.length ? entries.map((e) => `${e.name}${e.isDirectory() ? "/" : ""}`).join("  ") + "\n" : ""
        );
      }
      case "mkdir": {
        const targets = args.filter((a) => !a.startsWith("-"));
        if (targets.length === 0) return fail("mkdir: missing operand");
        for (const t of targets) {
          const { abs } = joinAndResolve(projectId, cwd, t);
          fs3.mkdirSync(abs, { recursive: true });
        }
        return ok("");
      }
      case "touch": {
        if (args.length === 0) return fail("touch: missing file operand");
        for (const t of args) {
          const { abs } = joinAndResolve(projectId, cwd, t);
          fs3.mkdirSync(path3.dirname(abs), { recursive: true });
          if (fs3.existsSync(abs)) {
            const now = /* @__PURE__ */ new Date();
            fs3.utimesSync(abs, now, now);
          } else {
            fs3.writeFileSync(abs, "", "utf-8");
          }
        }
        return ok("");
      }
      case "cat": {
        if (args.length === 0) return ok(stdin);
        let out = "";
        for (const t of args) {
          const { abs } = joinAndResolve(projectId, cwd, t);
          if (!fs3.existsSync(abs)) return fail(`cat: ${t}: No such file or directory`);
          if (fs3.statSync(abs).isDirectory()) return fail(`cat: ${t}: Is a directory`);
          out += fs3.readFileSync(abs, "utf-8");
        }
        return ok(out.endsWith("\n") || out === "" ? out : out + "\n");
      }
      case "cp": {
        const srcs = args.filter((a) => !a.startsWith("-"));
        if (srcs.length < 2) return fail("cp: missing destination file operand");
        const from = joinAndResolve(projectId, cwd, srcs[0]);
        let to = joinAndResolve(projectId, cwd, srcs[1]);
        if (!fs3.existsSync(from.abs)) return fail(`cp: cannot stat '${srcs[0]}': No such file or directory`);
        if (fs3.existsSync(to.abs) && fs3.statSync(to.abs).isDirectory()) {
          to = joinAndResolve(projectId, to.rel, path3.basename(from.abs));
        }
        fs3.cpSync(from.abs, to.abs, { recursive: true });
        return ok("");
      }
      case "mv": {
        if (args.length < 2) return fail("mv: missing destination file operand");
        const from = joinAndResolve(projectId, cwd, args[0]);
        let to = joinAndResolve(projectId, cwd, args[1]);
        if (!fs3.existsSync(from.abs)) return fail(`mv: cannot stat '${args[0]}': No such file or directory`);
        if (from.abs === projectDir) return fail("mv: cannot move workspace root");
        if (fs3.existsSync(to.abs) && fs3.statSync(to.abs).isDirectory()) {
          to = joinAndResolve(projectId, to.rel, path3.basename(from.abs));
        }
        fs3.mkdirSync(path3.dirname(to.abs), { recursive: true });
        fs3.renameSync(from.abs, to.abs);
        return ok("");
      }
      case "rm": {
        const flags = args.filter((a) => a.startsWith("-")).join("");
        const targets = args.filter((a) => !a.startsWith("-"));
        if (targets.length === 0) return fail("rm: missing operand");
        const recursive = flags.includes("r") || flags.includes("R");
        const force = flags.includes("f");
        for (const t of targets) {
          const { abs } = joinAndResolve(projectId, cwd, t);
          if (abs === projectDir) return fail("rm: refusing to remove workspace root");
          if (!fs3.existsSync(abs)) {
            if (force) continue;
            return fail(`rm: cannot remove '${t}': No such file or directory`);
          }
          const st = fs3.statSync(abs);
          if (st.isDirectory() && !recursive) {
            return fail(`rm: cannot remove '${t}': Is a directory (use -r)`);
          }
          fs3.rmSync(abs, { recursive, force });
        }
        return ok("");
      }
      case "find": {
        const targetArg = args[0] || ".";
        const { abs, rel } = joinAndResolve(projectId, cwd, targetArg);
        if (!fs3.existsSync(abs)) return fail(`find: '${targetArg}': No such file or directory`);
        const out = [];
        const walk = (d, p) => {
          out.push(p || ".");
          if (fs3.statSync(d).isDirectory()) {
            for (const entry of fs3.readdirSync(d, { withFileTypes: true })) {
              if (entry.name.startsWith(".codedev-")) continue;
              walk(path3.join(d, entry.name), p ? `${p}/${entry.name}` : entry.name);
            }
          }
        };
        walk(abs, targetArg === "." ? "." : rel);
        return ok(out.join("\n") + "\n");
      }
      case "grep": {
        const pattern = args[0];
        if (!pattern) return fail("grep: missing pattern");
        const regex = new RegExp(pattern, "i");
        const fileArg = args[1];
        if (!fileArg) {
          const lines = stdin.split("\n").filter((l) => regex.test(l));
          return ok(lines.length ? lines.join("\n") + "\n" : "");
        }
        const { abs } = joinAndResolve(projectId, cwd, fileArg);
        if (!fs3.existsSync(abs) || fs3.statSync(abs).isDirectory()) {
          return fail(`grep: ${fileArg}: No such file`);
        }
        const matches = fs3.readFileSync(abs, "utf-8").split("\n").map((l, idx) => ({ line: l, n: idx + 1 })).filter((x) => regex.test(x.line)).map((x) => `${x.n}: ${x.line}`);
        return ok(matches.length ? matches.join("\n") + "\n" : "");
      }
      case "head": {
        let count = 10;
        let fileArg;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === "-n" && args[i + 1]) {
            count = Math.max(1, parseInt(args[i + 1], 10) || 10);
            i++;
          } else if (!args[i].startsWith("-")) {
            fileArg = args[i];
          }
        }
        const content = fileArg ? fs3.readFileSync(joinAndResolve(projectId, cwd, fileArg).abs, "utf-8") : stdin;
        const out = content.split("\n").slice(0, count).join("\n");
        return ok(out ? out + "\n" : "");
      }
      case "tail": {
        let count = 10;
        let fileArg;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === "-n" && args[i + 1]) {
            count = Math.max(1, parseInt(args[i + 1], 10) || 10);
            i++;
          } else if (!args[i].startsWith("-")) {
            fileArg = args[i];
          }
        }
        const content = fileArg ? fs3.readFileSync(joinAndResolve(projectId, cwd, fileArg).abs, "utf-8") : stdin;
        const lines = content.replace(/\n$/, "").split("\n");
        const out = lines.slice(-count).join("\n");
        return ok(out ? out + "\n" : "");
      }
      case "python":
      case "python3": {
        if (args[0] === "--version" || args[0] === "-V") {
          const ver = await getPythonVersion();
          return ok(`Python ${ver}
`);
        }
        if (args[0] === "-c" && args[1] !== void 0) {
          const res2 = await runPythonScript({
            projectId,
            code: args[1],
            args: args.slice(2)
          });
          return { stdout: res2.stdout, stderr: res2.stderr, cwd, exitCode: res2.exitCode ?? 0 };
        }
        if (args.length === 0) {
          return ok('Python interactive console is available via the Editor -> Run or `python3 -c "..."`.\n');
        }
        const { rel } = joinAndResolve(projectId, cwd, args[0]);
        const res = await runPythonScript({
          projectId,
          filePath: rel,
          args: args.slice(1)
        });
        return { stdout: res.stdout, stderr: res.stderr, cwd, exitCode: res.exitCode ?? 0 };
      }
      case "php": {
        if (args[0] === "-v" || args[0] === "--version") {
          const ver = await getPhpVersion();
          return ok(`PHP ${ver} (embedded WebAssembly runtime)
`);
        }
        if (args[0] === "-r" && args[1] !== void 0) {
          const snippet = args[1].trim().startsWith("<?") ? args[1] : `<?php ${args[1]} ?>`;
          const res2 = await runPhpInstant({ projectId, code: snippet });
          return { stdout: res2.stdout, stderr: res2.stderr, cwd, exitCode: res2.exitCode ?? 0 };
        }
        if (args.length === 0) {
          return ok('Usage: php <file.php> | php -r "echo 1+2;" | php -v\n');
        }
        const { rel } = joinAndResolve(projectId, cwd, args[0]);
        const res = await runPhpInstant({ projectId, filePath: rel });
        return { stdout: res.stdout, stderr: res.stderr, cwd, exitCode: res.exitCode ?? 0 };
      }
      default:
        return fail(`${cmd}: command not found. Type 'help' to list supported commands.`, 127);
    }
  } catch (err) {
    return fail(`${cmd}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// server/localhostManager.ts
import http from "http";
import fs4 from "fs";
import path4 from "path";
var MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf"
};
var activeServer = null;
var state = {
  running: false,
  projectId: null,
  projectName: null,
  host: "127.0.0.1",
  port: 8080,
  url: null,
  startedAt: null,
  requestCount: 0,
  errorCount: 0,
  logs: [],
  lastError: null
};
function addLog(entry) {
  state.logs.unshift({
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
  if (state.logs.length > 150) {
    state.logs = state.logs.slice(0, 150);
  }
}
function getServerState() {
  return { ...state, logs: [...state.logs] };
}
async function handleProjectHttpRequest(opts) {
  const start = Date.now();
  const parsed = new URL(opts.requestUri || "/", `http://127.0.0.1:${opts.serverPort}`);
  const cleanPath = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
  const projectDir = getProjectDir(opts.projectId);
  if (!fs4.existsSync(projectDir)) {
    return {
      statusCode: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
      body: Buffer.from(`Invalid document root for project: ${opts.projectId}`),
      stderr: `Document root missing: ${opts.projectId}`,
      durationMs: Date.now() - start
    };
  }
  let candidateRel = cleanPath;
  let candidateAbs = resolveSafeProjectPath(opts.projectId, candidateRel);
  if (fs4.existsSync(candidateAbs) && fs4.statSync(candidateAbs).isDirectory()) {
    const indexes = ["index.php", "index.html", "home.php", "index.htm"];
    const found = indexes.find((idx) => fs4.existsSync(path4.join(candidateAbs, idx)));
    if (!found) {
      return {
        statusCode: 404,
        headers: { "content-type": "text/html; charset=utf-8" },
        body: Buffer.from(
          `<!doctype html><html><body style="font-family:system-ui;padding:32px"><h2>404 \u2014 No Index File</h2><p>Create <code>index.php</code> or <code>index.html</code> in this project.</p></body></html>`
        ),
        stderr: "Missing index file in project directory",
        durationMs: Date.now() - start
      };
    }
    candidateRel = candidateRel ? `${candidateRel}/${found}` : found;
    candidateAbs = resolveSafeProjectPath(opts.projectId, candidateRel);
  }
  if (!fs4.existsSync(candidateAbs)) {
    return {
      statusCode: 404,
      headers: { "content-type": "text/html; charset=utf-8" },
      body: Buffer.from(
        `<!doctype html><html><body style="font-family:system-ui;padding:32px"><h2>404 Not Found</h2><p>File <code>${cleanPath.replace(/</g, "&lt;")}</code> does not exist.</p></body></html>`
      ),
      stderr: `Not found: /${cleanPath}`,
      durationMs: Date.now() - start
    };
  }
  if (candidateAbs.toLowerCase().endsWith(".php")) {
    return executePhpHttpRequest({
      projectId: opts.projectId,
      scriptRelPath: candidateRel,
      method: opts.method,
      requestUri: opts.requestUri,
      headers: opts.headers,
      body: opts.body,
      serverPort: opts.serverPort
    });
  }
  const ext = path4.extname(candidateAbs).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const fileBuf = fs4.readFileSync(candidateAbs);
  return {
    statusCode: 200,
    headers: { "content-type": contentType },
    body: fileBuf,
    stderr: "",
    durationMs: Date.now() - start
  };
}
async function startLocalServer(projectId, preferredPort) {
  if (activeServer) {
    await stopLocalServer();
  }
  const projectDir = getProjectDir(projectId);
  if (!fs4.existsSync(projectDir)) {
    state.lastError = `Invalid document root: project '${projectId}' does not exist.`;
    addLog({ level: "error", message: state.lastError });
    throw new Error(state.lastError);
  }
  const meta = readAllProjectMeta().find((p) => p.id === projectId);
  const requestedPort = preferredPort && preferredPort >= 1024 && preferredPort <= 65535 ? preferredPort : 8080;
  const tryBind = (port) => new Promise((resolve, reject) => {
    const server2 = http.createServer(async (req, res) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", async () => {
        const reqBody = Buffer.concat(chunks);
        const headers = {};
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === "string") headers[k.toLowerCase()] = v;
          else if (Array.isArray(v)) headers[k.toLowerCase()] = v.join("; ");
        }
        try {
          const result = await handleProjectHttpRequest({
            projectId,
            method: req.method || "GET",
            requestUri: req.url || "/",
            headers,
            body: reqBody,
            serverPort: port
          });
          state.requestCount += 1;
          if (result.statusCode >= 400 || result.stderr) {
            if (result.stderr) {
              state.errorCount += 1;
              addLog({
                level: "error",
                method: req.method || "GET",
                path: req.url || "/",
                statusCode: result.statusCode,
                durationMs: result.durationMs,
                message: result.stderr.trim().slice(0, 400)
              });
            }
          }
          addLog({
            level: "request",
            method: req.method || "GET",
            path: req.url || "/",
            statusCode: result.statusCode,
            durationMs: result.durationMs,
            message: `${req.method || "GET"} ${req.url || "/"} -> ${result.statusCode} (${result.durationMs}ms)`
          });
          for (const [k, v] of Object.entries(result.headers)) {
            if (k === "content-length" || k === "transfer-encoding") continue;
            res.setHeader(k, v);
          }
          res.statusCode = result.statusCode;
          res.end(result.body);
        } catch (err) {
          state.errorCount += 1;
          const msg = err instanceof Error ? err.message : String(err);
          addLog({ level: "error", method: req.method, path: req.url, statusCode: 500, message: msg });
          res.statusCode = 500;
          res.setHeader("content-type", "text/plain; charset=utf-8");
          res.end(`Server error: ${msg}`);
        }
      });
    });
    server2.once("error", reject);
    server2.listen(port, "127.0.0.1", () => {
      server2.removeListener("error", reject);
      resolve(server2);
    });
  });
  let boundPort = requestedPort;
  let server = null;
  let conflictMsg = null;
  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      server = await tryBind(requestedPort + attempt);
      boundPort = requestedPort + attempt;
      break;
    } catch (err) {
      const code = err?.code;
      if (code === "EADDRINUSE" && attempt === 0) {
        conflictMsg = `Port ${requestedPort} was in use; switched automatically to an available port.`;
      } else if (code !== "EADDRINUSE") {
        state.lastError = err instanceof Error ? err.message : String(err);
        addLog({ level: "error", message: state.lastError });
        throw err;
      }
    }
  }
  if (!server) {
    state.lastError = `No free loopback port found between ${requestedPort} and ${requestedPort + 14}.`;
    addLog({ level: "error", message: state.lastError });
    throw new Error(state.lastError);
  }
  activeServer = server;
  state = {
    running: true,
    projectId,
    projectName: meta?.name || projectId,
    host: "127.0.0.1",
    port: boundPort,
    url: `http://127.0.0.1:${boundPort}/`,
    startedAt: (/* @__PURE__ */ new Date()).toISOString(),
    requestCount: 0,
    errorCount: 0,
    logs: [],
    lastError: null
  };
  if (conflictMsg) {
    addLog({ level: "info", message: conflictMsg });
  }
  addLog({
    level: "info",
    message: `Started loopback server for "${state.projectName}" at ${state.url}`
  });
  return getServerState();
}
async function stopLocalServer() {
  if (activeServer) {
    await new Promise((resolve) => {
      activeServer?.close(() => resolve());
      activeServer = null;
    });
    addLog({ level: "info", message: `Stopped server on port ${state.port}` });
  }
  state = {
    ...state,
    running: false,
    url: null,
    startedAt: null
  };
  return getServerState();
}
function clearServerLogs() {
  state.logs = [];
}
function recordProxyRequest(method, reqPath, statusCode, durationMs, stderr) {
  if (!state.running) return;
  state.requestCount += 1;
  if (stderr) {
    state.errorCount += 1;
    addLog({ level: "error", method, path: reqPath, statusCode, durationMs, message: stderr.trim().slice(0, 400) });
  }
  addLog({
    level: "request",
    method,
    path: reqPath,
    statusCode,
    durationMs,
    message: `${method} ${reqPath} -> ${statusCode} (${durationMs}ms)`
  });
}

// server/databaseEngine.ts
import { spawn as spawn2 } from "child_process";
import fs5 from "fs";
import path5 from "path";
var DB_DIR = path5.join(WORKSPACE_ROOT, ".databases");
var SQLITE_BRIDGE = `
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
function ensureDbDir() {
  ensureWorkspaceRoot();
  if (!fs5.existsSync(DB_DIR)) {
    fs5.mkdirSync(DB_DIR, { recursive: true });
  }
}
function isValidDbName(name) {
  return typeof name === "string" && /^[a-zA-Z0-9_-]{1,48}$/.test(name);
}
function isValidIdentifier(ident) {
  return typeof ident === "string" && /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(ident);
}
function resolveDbPath(name) {
  ensureDbDir();
  if (!isValidDbName(name)) {
    throw new Error("Invalid database name. Use letters, numbers, underscores, or hyphens.");
  }
  const resolved = path5.resolve(DB_DIR, `${name}.sqlite`);
  if (!resolved.startsWith(DB_DIR + path5.sep)) {
    throw new Error("Database path escapes storage directory.");
  }
  return resolved;
}
function callBridge(payload) {
  return new Promise((resolve, reject) => {
    const proc = spawn2("/usr/bin/python3", ["-c", SQLITE_BRIDGE], {
      shell: false,
      env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" }
    });
    let out = "";
    let err = "";
    proc.stdout.on("data", (d) => out += d.toString());
    proc.stderr.on("data", (d) => err += d.toString());
    proc.on("close", (code) => {
      if (!out.trim()) {
        return reject(new Error(err.trim() || `SQLite bridge exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(out));
      } catch {
        reject(new Error(`Invalid SQLite bridge response: ${out.slice(0, 200)}`));
      }
    });
    proc.on("error", reject);
    proc.stdin.write(JSON.stringify(payload));
    proc.stdin.end();
  });
}
async function seedDefaultDatabaseIfEmpty() {
  ensureDbDir();
  const files = fs5.readdirSync(DB_DIR).filter((f) => f.endsWith(".sqlite"));
  if (files.length > 0) return;
  const dbPath = resolveDbPath("codedev_demo");
  await callBridge({
    op: "import_sql",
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
`
  });
}
async function listDatabases() {
  ensureDbDir();
  await seedDefaultDatabaseIfEmpty();
  const files = fs5.readdirSync(DB_DIR).filter((f) => f.endsWith(".sqlite")).sort();
  const databases = [];
  let sqliteVersion = "3.40.1";
  for (const fileName of files) {
    const name = fileName.replace(/\.sqlite$/, "");
    const full = path5.join(DB_DIR, fileName);
    const stat = fs5.statSync(full);
    try {
      const info = await callBridge({
        op: "inspect",
        dbPath: full
      });
      if (info.sqliteVersion) sqliteVersion = info.sqliteVersion;
      databases.push({
        name,
        fileName,
        sizeBytes: stat.size,
        tableCount: info.ok ? info.tables.length : 0,
        modifiedAt: stat.mtime.toISOString()
      });
    } catch {
      databases.push({
        name,
        fileName,
        sizeBytes: stat.size,
        tableCount: 0,
        modifiedAt: stat.mtime.toISOString()
      });
    }
  }
  return { databases, sqliteVersion };
}
async function createDatabase(name) {
  const dbPath = resolveDbPath(name);
  if (fs5.existsSync(dbPath)) {
    throw new Error(`Database '${name}' already exists.`);
  }
  const res = await callBridge({ op: "init", dbPath });
  if (!res.ok) throw new Error(res.error || "Could not create database");
}
function deleteDatabase(name) {
  const dbPath = resolveDbPath(name);
  if (!fs5.existsSync(dbPath)) {
    throw new Error(`Database '${name}' not found.`);
  }
  fs5.unlinkSync(dbPath);
}
async function inspectDatabase(name) {
  const dbPath = resolveDbPath(name);
  if (!fs5.existsSync(dbPath)) {
    throw new Error(`Database '${name}' not found.`);
  }
  const res = await callBridge({
    op: "inspect",
    dbPath
  });
  if (!res.ok) throw new Error(res.error || "Failed to inspect database");
  return { tables: res.tables, sqliteVersion: res.sqliteVersion };
}
async function executeSqlQuery(name, sql) {
  const dbPath = resolveDbPath(name);
  if (!fs5.existsSync(dbPath)) {
    throw new Error(`Database '${name}' not found.`);
  }
  const res = await callBridge({ op: "query", dbPath, sql });
  return {
    ok: Boolean(res.ok),
    columns: res.columns || [],
    rows: res.rows || [],
    rowCount: res.rowCount || 0,
    message: res.message || "",
    error: res.error,
    durationMs: res.durationMs || 0
  };
}
async function getTableRows(name, table, limit = 100, offset = 0) {
  const dbPath = resolveDbPath(name);
  const res = await callBridge({ op: "rows", dbPath, table, limit, offset });
  if (!res.ok) throw new Error(res.error || "Failed to read table rows");
  return { columns: res.columns, rows: res.rows, total: res.total };
}
async function insertTableRow(name, table, values) {
  const dbPath = resolveDbPath(name);
  const res = await callBridge({
    op: "insert",
    dbPath,
    table,
    values
  });
  if (!res.ok) throw new Error(res.error || "Insert failed");
  return res.rowid;
}
async function deleteTableRow(name, table, rowid) {
  const dbPath = resolveDbPath(name);
  const res = await callBridge({
    op: "delete_row",
    dbPath,
    table,
    rowid
  });
  if (!res.ok) throw new Error(res.error || "Delete row failed");
}
async function createTableVisual(name, tableName, columns) {
  if (!isValidIdentifier(tableName)) {
    throw new Error("Invalid table name. Use letters, numbers, and underscores.");
  }
  const allowedTypes = /* @__PURE__ */ new Set(["INTEGER", "TEXT", "REAL", "BLOB", "NUMERIC"]);
  if (!Array.isArray(columns) || columns.length === 0) {
    throw new Error("Add at least one column.");
  }
  const colDefs = columns.map((col) => {
    if (!isValidIdentifier(col.name)) {
      throw new Error(`Invalid column name: ${col.name}`);
    }
    const safeType = allowedTypes.has(col.type.toUpperCase()) ? col.type.toUpperCase() : "TEXT";
    const parts = [`"${col.name}"`, safeType];
    if (col.primaryKey) {
      parts.push("PRIMARY KEY");
      if (col.autoIncrement && safeType === "INTEGER") parts.push("AUTOINCREMENT");
    } else if (col.notNull) {
      parts.push("NOT NULL");
    }
    return parts.join(" ");
  });
  const sql = `CREATE TABLE "${tableName}" (
  ${colDefs.join(",\n  ")}
);`;
  const res = await executeSqlQuery(name, sql);
  if (!res.ok) throw new Error(res.error || "Failed to create table");
}
async function dropTable(name, table) {
  const dbPath = resolveDbPath(name);
  const res = await callBridge({
    op: "drop_table",
    dbPath,
    table
  });
  if (!res.ok) throw new Error(res.error || "Failed to drop table");
}
async function exportDatabaseSql(name) {
  const dbPath = resolveDbPath(name);
  const res = await callBridge({
    op: "dump",
    dbPath
  });
  if (!res.ok) throw new Error(res.error || "Export failed");
  return res.sql;
}
async function importDatabaseSql(name, sql) {
  const dbPath = resolveDbPath(name);
  const res = await callBridge({
    op: "import_sql",
    dbPath,
    sql
  });
  if (!res.ok) throw new Error(res.error || "Import failed");
}

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var isProd = process.env.NODE_ENV === "production";
async function bootstrap() {
  seedDefaultProjectsIfEmpty();
  await seedDefaultDatabaseIfEmpty().catch(() => {
  });
  const app = express();
  app.use(express.json({ limit: "15mb" }));
  app.use(express.urlencoded({ extended: true, limit: "5mb" }));
  app.use(express.raw({ type: ["application/zip", "application/octet-stream"], limit: "25mb" }));
  app.get("/api/status", async (_req, res) => {
    try {
      const [pythonVersion, phpVersion] = await Promise.all([
        getPythonVersion(),
        getPhpVersion()
      ]);
      const projects = readAllProjectMeta();
      const usedBytes = getDirectorySize(WORKSPACE_ROOT);
      res.json({
        python: {
          available: pythonVersion !== "Unavailable",
          version: pythonVersion,
          engine: "CPython 3.11 (local server process)"
        },
        php: {
          available: phpVersion !== "Unavailable",
          version: phpVersion,
          engine: "PHP 8.3 WebAssembly (@php-wasm/node)"
        },
        terminal: {
          available: true,
          mode: "Isolated workspace shell"
        },
        server: getServerState(),
        storage: {
          workspacePath: ".codedev-workspace",
          usedBytes,
          projectCount: projects.length
        }
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/packages/python", async (_req, res) => {
    try {
      const info = await getPythonPackages();
      res.json(info);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/projects", (_req, res) => {
    try {
      const projects = readAllProjectMeta().map((p) => {
        const dir = getProjectDir(p.id);
        return {
          ...p,
          sizeBytes: fs6.existsSync(dir) ? getDirectorySize(dir) : 0
        };
      });
      res.json({ projects });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/projects", (req, res) => {
    try {
      const { name, type, description, fileName, files, useTemplate } = req.body;
      const inferTypeFromFiles = (names) => {
        if (names.some((n) => n.toLowerCase().endsWith(".php"))) return "php";
        if (names.some((n) => n.toLowerCase().endsWith(".py"))) return "python";
        if (names.some((n) => n.toLowerCase().endsWith(".html") || n.toLowerCase().endsWith(".htm"))) return "html";
        return "empty";
      };
      let customFiles;
      let resolvedType = type === "html" || type === "php" || type === "python" || type === "empty" ? type : "empty";
      let projectName = (name || "").trim();
      if (files && typeof files === "object" && Object.keys(files).length > 0) {
        const cleaned = {};
        for (const [k, v] of Object.entries(files)) {
          const safeKey = k.trim().replace(/\\/g, "/").replace(/^\/+/, "");
          if (!safeKey || safeKey.includes("..")) continue;
          cleaned[safeKey] = typeof v === "string" ? v : "";
        }
        if (Object.keys(cleaned).length === 0) {
          return res.status(400).json({ error: "Please provide at least one valid file name." });
        }
        customFiles = cleaned;
        resolvedType = type ? resolvedType : inferTypeFromFiles(Object.keys(cleaned));
        if (!projectName) {
          projectName = Object.keys(cleaned)[0].split("/").pop() || "Untitled Project";
        }
      } else if (!useTemplate) {
        const rawFile = (fileName || projectName || "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
        if (!rawFile || rawFile.includes("..")) {
          return res.status(400).json({ error: "Please enter a valid file name." });
        }
        customFiles = { [rawFile]: "" };
        resolvedType = type ? resolvedType : inferTypeFromFiles([rawFile]);
        if (!projectName) {
          projectName = rawFile.split("/").pop() || rawFile;
        }
      }
      const meta = createProjectOnDisk(
        projectName || "Untitled Project",
        resolvedType,
        description,
        customFiles
      );
      res.status(201).json({ project: meta });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.patch("/api/projects/:id", (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: "Invalid project ID" });
      const { name, description, lastOpenedFile } = req.body;
      const all = readAllProjectMeta();
      const idx = all.findIndex((p) => p.id === id);
      if (idx === -1) return res.status(404).json({ error: "Project not found" });
      all[idx] = {
        ...all[idx],
        name: typeof name === "string" && name.trim() ? name.trim() : all[idx].name,
        description: typeof description === "string" ? description : all[idx].description,
        lastOpenedFile: typeof lastOpenedFile === "string" ? lastOpenedFile : all[idx].lastOpenedFile,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      writeAllProjectMeta(all);
      res.json({ project: all[idx] });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/projects/:id/duplicate", (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: "Invalid project ID" });
      const all = readAllProjectMeta();
      const original = all.find((p) => p.id === id);
      if (!original) return res.status(404).json({ error: "Project not found" });
      const srcDir = getProjectDir(id);
      const customFiles = {};
      const entries = listProjectFiles(id);
      for (const e of entries) {
        if (e.isDirectory) continue;
        const abs = path6.join(srcDir, e.path);
        customFiles[e.path] = fs6.readFileSync(abs, "utf-8");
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
  app.delete("/api/projects/:id", async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: "Invalid project ID" });
      const srv = getServerState();
      if (srv.running && srv.projectId === id) {
        await stopLocalServer();
      }
      const dir = getProjectDir(id);
      if (fs6.existsSync(dir)) {
        fs6.rmSync(dir, { recursive: true, force: true });
      }
      const remaining = readAllProjectMeta().filter((p) => p.id !== id);
      writeAllProjectMeta(remaining);
      res.json({ deleted: id });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/projects/:id/export", async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: "Invalid project ID" });
      const dir = getProjectDir(id);
      if (!fs6.existsSync(dir)) return res.status(404).json({ error: "Project not found" });
      const zip = new JSZip();
      const entries = listProjectFiles(id);
      for (const entry of entries) {
        if (entry.isDirectory) {
          zip.folder(entry.path);
        } else {
          const data = fs6.readFileSync(resolveSafeProjectPath(id, entry.path));
          zip.file(entry.path, data);
        }
      }
      const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${id}.zip"`);
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/projects/import", async (req, res) => {
    try {
      const { name, type, files } = req.body;
      if (!files || typeof files !== "object" || Object.keys(files).length === 0) {
        return res.status(400).json({ error: "ZIP archive contains no readable files." });
      }
      const detectedType = type || (Object.keys(files).some((f) => f.endsWith(".php")) ? "php" : Object.keys(files).some((f) => f.endsWith(".py")) ? "python" : Object.keys(files).some((f) => f.endsWith(".html")) ? "html" : "empty");
      const project = createProjectOnDisk(
        name || "Imported Project",
        detectedType,
        "Imported from ZIP archive",
        files
      );
      res.status(201).json({ project });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/projects/:id/files", (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidProjectId(id)) return res.status(400).json({ error: "Invalid project ID" });
      const files = listProjectFiles(id);
      res.json({ files });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/projects/:id/file", (req, res) => {
    try {
      const { id } = req.params;
      const relPath = String(req.query.path || "");
      if (!relPath) return res.status(400).json({ error: "Missing path parameter" });
      const abs = resolveSafeProjectPath(id, relPath);
      if (!fs6.existsSync(abs) || fs6.statSync(abs).isDirectory()) {
        return res.status(404).json({ error: `File not found: ${relPath}` });
      }
      const content = fs6.readFileSync(abs, "utf-8");
      const stat = fs6.statSync(abs);
      res.json({ path: relPath, content, size: stat.size, modifiedAt: stat.mtime.toISOString() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.put("/api/projects/:id/file", (req, res) => {
    try {
      const { id } = req.params;
      const { path: relPath, content } = req.body;
      if (!relPath) return res.status(400).json({ error: "Missing file path" });
      const abs = resolveSafeProjectPath(id, relPath);
      fs6.mkdirSync(path6.dirname(abs), { recursive: true });
      fs6.writeFileSync(abs, typeof content === "string" ? content : "", "utf-8");
      const all = readAllProjectMeta();
      const idx = all.findIndex((p) => p.id === id);
      if (idx !== -1) {
        all[idx].updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        all[idx].lastOpenedFile = relPath;
        writeAllProjectMeta(all);
      }
      res.json({ saved: true, path: relPath, size: Buffer.byteLength(content || "", "utf-8") });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/projects/:id/mkdir", (req, res) => {
    try {
      const { id } = req.params;
      const { path: relPath } = req.body;
      if (!relPath) return res.status(400).json({ error: "Missing directory path" });
      const abs = resolveSafeProjectPath(id, relPath);
      fs6.mkdirSync(abs, { recursive: true });
      res.json({ created: relPath });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/projects/:id/rename", (req, res) => {
    try {
      const { id } = req.params;
      const { oldPath, newPath } = req.body;
      if (!oldPath || !newPath) return res.status(400).json({ error: "Missing oldPath or newPath" });
      const from = resolveSafeProjectPath(id, oldPath);
      const to = resolveSafeProjectPath(id, newPath);
      if (!fs6.existsSync(from)) return res.status(404).json({ error: "Source not found" });
      fs6.mkdirSync(path6.dirname(to), { recursive: true });
      fs6.renameSync(from, to);
      res.json({ oldPath, newPath });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.delete("/api/projects/:id/file", (req, res) => {
    try {
      const { id } = req.params;
      const relPath = String(req.query.path || "");
      if (!relPath) return res.status(400).json({ error: "Missing path parameter" });
      const abs = resolveSafeProjectPath(id, relPath);
      const projectDir = getProjectDir(id);
      if (abs === projectDir) return res.status(400).json({ error: "Cannot delete project root" });
      if (!fs6.existsSync(abs)) return res.status(404).json({ error: "Path not found" });
      fs6.rmSync(abs, { recursive: true, force: true });
      res.json({ deleted: relPath });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/projects/:id/search", (req, res) => {
    try {
      const { id } = req.params;
      const query = String(req.query.q || "").trim();
      if (!query) return res.json({ matches: [] });
      const lower = query.toLowerCase();
      const matches = [];
      for (const entry of listProjectFiles(id)) {
        if (entry.isDirectory) continue;
        if (entry.size > 512 * 1024) continue;
        try {
          const content = fs6.readFileSync(resolveSafeProjectPath(id, entry.path), "utf-8");
          const lines = content.split("\n");
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(lower)) {
              matches.push({ file: entry.path, line: i + 1, text: lines[i].trim().slice(0, 180) });
              if (matches.length >= 200) break;
            }
          }
        } catch {
        }
        if (matches.length >= 200) break;
      }
      res.json({ matches });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/run/python", async (req, res) => {
    try {
      const { projectId, filePath, code, args, timeoutMs, runId } = req.body;
      if (!projectId || !isValidProjectId(projectId)) {
        return res.status(400).json({ error: "Valid projectId required" });
      }
      const result = await runPythonScript({
        projectId,
        filePath,
        code,
        args: Array.isArray(args) ? args.map(String) : [],
        timeoutMs,
        runId
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/run/python/stop", (req, res) => {
    const { runId } = req.body;
    const stopped = stopPythonRun(runId);
    res.json({ stopped });
  });
  app.post("/api/run/php", async (req, res) => {
    try {
      const { projectId, filePath, code, timeoutMs } = req.body;
      if (!projectId || !isValidProjectId(projectId)) {
        return res.status(400).json({ error: "Valid projectId required" });
      }
      const result = await runPhpInstant({ projectId, filePath, code, timeoutMs });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/terminal/exec", async (req, res) => {
    try {
      const { projectId, command, cwd } = req.body;
      if (!projectId || !isValidProjectId(projectId)) {
        return res.status(400).json({ error: "Valid projectId required" });
      }
      const result = await executeTerminalCommand(projectId, String(command || ""), String(cwd || ""));
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/db", async (_req, res) => {
    try {
      const data = await listDatabases();
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/db", async (req, res) => {
    try {
      const { name } = req.body;
      await createDatabase(String(name || "").trim());
      res.status(201).json({ created: String(name || "").trim() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.delete("/api/db/:name", (req, res) => {
    try {
      deleteDatabase(req.params.name);
      res.json({ deleted: req.params.name });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/db/:name", async (req, res) => {
    try {
      const info = await inspectDatabase(req.params.name);
      res.json(info);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/db/:name/query", async (req, res) => {
    try {
      const { sql } = req.body;
      const result = await executeSqlQuery(req.params.name, String(sql || ""));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/db/:name/tables", async (req, res) => {
    try {
      const { tableName, columns } = req.body;
      await createTableVisual(req.params.name, String(tableName || "").trim(), columns || []);
      res.status(201).json({ created: String(tableName || "").trim() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.delete("/api/db/:name/tables/:table", async (req, res) => {
    try {
      await dropTable(req.params.name, req.params.table);
      res.json({ dropped: req.params.table });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/db/:name/tables/:table/rows", async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
      const offset = Math.max(Number(req.query.offset) || 0, 0);
      const data = await getTableRows(req.params.name, req.params.table, limit, offset);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/db/:name/tables/:table/rows", async (req, res) => {
    try {
      const { values } = req.body;
      const rowid = await insertTableRow(req.params.name, req.params.table, values || {});
      res.status(201).json({ rowid });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.delete("/api/db/:name/tables/:table/rows/:rowid", async (req, res) => {
    try {
      await deleteTableRow(req.params.name, req.params.table, Number(req.params.rowid));
      res.json({ deleted: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/db/:name/export", async (req, res) => {
    try {
      const sql = await exportDatabaseSql(req.params.name);
      res.setHeader("Content-Type", "application/sql; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${req.params.name}.sql"`);
      res.send(sql);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/db/:name/import", async (req, res) => {
    try {
      const { sql } = req.body;
      await importDatabaseSql(req.params.name, String(sql || ""));
      res.json({ imported: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/server/status", (_req, res) => {
    res.json(getServerState());
  });
  app.post("/api/server/start", async (req, res) => {
    try {
      const { projectId, port } = req.body;
      if (!projectId || !isValidProjectId(projectId)) {
        return res.status(400).json({ error: "Valid projectId required" });
      }
      const st = await startLocalServer(projectId, port ? Number(port) : void 0);
      res.json(st);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/server/stop", async (_req, res) => {
    const st = await stopLocalServer();
    res.json(st);
  });
  app.post("/api/server/restart", async (req, res) => {
    try {
      const current = getServerState();
      const targetId = req.body?.projectId || current.projectId;
      const targetPort = req.body?.port || current.port;
      if (!targetId) return res.status(400).json({ error: "No project selected to restart." });
      const st = await startLocalServer(targetId, targetPort);
      res.json(st);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/server/logs/clear", (_req, res) => {
    clearServerLogs();
    res.json({ cleared: true });
  });
  app.all("/preview/:projectId/*", async (req, res) => {
    try {
      const projectId = req.params.projectId;
      if (!isValidProjectId(projectId)) return res.status(400).send("Invalid project ID");
      const subPath = req.params[0] || "";
      const qIdx = req.originalUrl.indexOf("?");
      const query = qIdx !== -1 ? req.originalUrl.slice(qIdx) : "";
      const requestUri = `/${subPath}${query}`;
      const headers = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") headers[k.toLowerCase()] = v;
        else if (Array.isArray(v)) headers[k.toLowerCase()] = v.join("; ");
      }
      let bodyBuf = Buffer.alloc(0);
      if (req.method !== "GET" && req.method !== "HEAD") {
        if (Buffer.isBuffer(req.body)) {
          bodyBuf = req.body;
        } else if (req.headers["content-type"]?.includes("application/x-www-form-urlencoded") && req.body && typeof req.body === "object") {
          bodyBuf = Buffer.from(new URLSearchParams(req.body).toString());
        } else if (req.body && typeof req.body === "object" && Object.keys(req.body).length > 0) {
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
        serverPort: srvState.running ? srvState.port : 8080
      });
      if (srvState.running && srvState.projectId === projectId) {
        recordProxyRequest(req.method, requestUri, result.statusCode, result.durationMs, result.stderr);
      }
      let outBody = result.body;
      const ct = result.headers["content-type"] || "";
      if (ct.includes("text/html")) {
        const html = outBody.toString("utf-8");
        const bridge = `<script>(function(){const send=(level,args)=>{try{parent.postMessage({source:'codedev-preview',level,message:args.map(a=>{if(typeof a==='object'){try{return JSON.stringify(a);}catch{return String(a);}}return String(a);}).join(' ')},'*');}catch{}};const oLog=console.log,oWarn=console.warn,oErr=console.error;console.log=function(...a){send('log',a);oLog.apply(console,a);};console.warn=function(...a){send('warn',a);oWarn.apply(console,a);};console.error=function(...a){send('error',a);oErr.apply(console,a);};window.addEventListener('error',function(e){send('error',[e.message+' (line '+e.lineno+')']);});window.addEventListener('unhandledrejection',function(e){send('error',['Unhandled rejection: '+(e.reason&&e.reason.message?e.reason.message:e.reason)]);});})();</script>`;
        if (html.includes("</head>")) {
          outBody = Buffer.from(html.replace("</head>", `${bridge}</head>`));
        } else {
          outBody = Buffer.from(`${bridge}${html}`);
        }
      }
      for (const [k, v] of Object.entries(result.headers)) {
        if (k === "content-length" || k === "transfer-encoding" || k === "x-frame-options") continue;
        res.setHeader(k, v);
      }
      res.status(result.statusCode).send(outBody);
    } catch (err) {
      res.status(500).send(`Preview error: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  app.get("/preview/:projectId", (req, res) => {
    res.redirect(`/preview/${req.params.projectId}/`);
  });
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
        watch: process.env.DISABLE_HMR === "true" ? null : {}
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path6.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path6.join(distDir, "index.html"));
    });
  }
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Code Dev server listening on http://localhost:${PORT}`);
  });
  const cleanup = async () => {
    stopPythonRun();
    await stopLocalServer();
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", cleanup);
  process.on("SIGINT", cleanup);
}
bootstrap().catch((err) => {
  console.error("Failed to start Code Dev server:", err);
  process.exit(1);
});
