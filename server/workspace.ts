import path from 'path';
import fs from 'fs';

export const WORKSPACE_ROOT = path.resolve(process.cwd(), '.codedev-workspace');
export const META_FILE = path.join(WORKSPACE_ROOT, '.projects-meta.json');

export type ProjectType = 'html' | 'php' | 'python' | 'empty';

export interface ProjectMeta {
  id: string;
  name: string;
  type: ProjectType;
  description: string;
  createdAt: string;
  updatedAt: string;
  entryFile: string;
  lastOpenedFile?: string;
}

export interface FileEntry {
  path: string; // relative posix path e.g. "src/app.py"
  name: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
}

export function ensureWorkspaceRoot(): void {
  if (!fs.existsSync(WORKSPACE_ROOT)) {
    fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
  }
}

export function isValidProjectId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}

export function getProjectDir(projectId: string): string {
  if (!isValidProjectId(projectId)) {
    throw new Error('Invalid project ID');
  }
  const resolved = path.resolve(WORKSPACE_ROOT, projectId);
  if (!resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Project path escapes workspace root');
  }
  return resolved;
}

export function resolveSafeProjectPath(projectId: string, relPath: string): string {
  const projectDir = getProjectDir(projectId);
  const cleaned = (relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(projectDir, cleaned);
  if (resolved !== projectDir && !resolved.startsWith(projectDir + path.sep)) {
    throw new Error('Access denied: path escapes project directory');
  }
  return resolved;
}

export function readAllProjectMeta(): ProjectMeta[] {
  ensureWorkspaceRoot();
  if (!fs.existsSync(META_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(META_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeAllProjectMeta(projects: ProjectMeta[]): void {
  ensureWorkspaceRoot();
  fs.writeFileSync(META_FILE, JSON.stringify(projects, null, 2), 'utf-8');
}

export function listProjectFiles(projectId: string): FileEntry[] {
  const projectDir = getProjectDir(projectId);
  if (!fs.existsSync(projectDir)) return [];
  const results: FileEntry[] = [];

  const walk = (dir: string, relPrefix: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });
    for (const entry of entries) {
      if (entry.name.startsWith('.codedev-')) continue;
      const fullPath = path.join(dir, entry.name);
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const stat = fs.statSync(fullPath);
      results.push({
        path: relPath,
        name: entry.name,
        isDirectory: entry.isDirectory(),
        size: entry.isDirectory() ? 0 : stat.size,
        modifiedAt: stat.mtime.toISOString(),
      });
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      }
    }
  };

  walk(projectDir, '');
  return results;
}

export function getDirectorySize(dir: string): number {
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
        // ignore transient file error
      }
    }
  }
  return total;
}

export function getTemplateFiles(type: ProjectType, projectName: string): Record<string, string> {
  if (type === 'html') {
    return {
      'index.html': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(projectName)}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <p class="eyebrow">HTML · CSS · JavaScript</p>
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
      'about.html': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>About — ${escapeHtmlText(projectName)}</title>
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
      'style.css': `:root {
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
      'script.js': `let count = 0;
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
`,
    };
  }

  if (type === 'php') {
    return {
      'index.php': `<?php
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
  <title><?= $name ?> — PHP Site</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <p class="eyebrow">PHP <?= PHP_VERSION ?> · Visits: <?= $_SESSION['visits'] ?></p>
    <h1>Welcome to <?= $name ?></h1>
    <p class="lead">Result: <strong><?= 100 + 200 ?></strong> · Server time: <?= date('Y-m-d H:i:s') ?></p>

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
      'instant.php': `<?php
$name = "Code Dev";
echo "Code Dev PHP Instant Test\\n";
echo "Welcome to " . $name . "\\n";
echo (100 + 200) . "\\n";
echo "PHP Version: " . PHP_VERSION . "\\n";
?>
`,
      'style.css': `:root {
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
      'script.js': `console.log('PHP Localhost site loaded cleanly.');\n`,
    };
  }

  if (type === 'python') {
    return {
      'main.py': `import datetime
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
      'helpers.py': `def greet(name: str) -> str:
    return f"Hello from local module helpers.py, {name}!"
`,
      'requirements.txt': `# Python standard library runs offline with zero installs.
# For Android builds with Chaquopy, add verified packages to build.gradle.kts:
#   chaquopy { defaultConfig { pip { install("requests") } } }
`,
      'README.md': `# ${projectName}

A local Python 3 project created with Code Dev.

## Files
- \`main.py\` — Entry point importing local module \`helpers.py\`
- \`helpers.py\` — Local Python helper module
- \`requirements.txt\` — Dependency notes
`,
    };
  }

  return {
    'README.md': `# ${projectName}\n\nEmpty workspace ready for your files.\n`,
  };
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createProjectOnDisk(
  name: string,
  type: ProjectType,
  description?: string,
  customFiles?: Record<string, string>
): ProjectMeta {
  ensureWorkspaceRoot();
  const baseSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'project';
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
    fs.writeFileSync(absPath, content, 'utf-8');
  }

  const now = new Date().toISOString();
  const fileKeys = Object.keys(files);
  const entryFile = customFiles
    ? fileKeys[0] || 'untitled.txt'
    : type === 'html'
    ? 'index.html'
    : type === 'php'
    ? 'index.php'
    : type === 'python'
    ? 'main.py'
    : fileKeys[0] || 'README.md';

  const meta: ProjectMeta = {
    id,
    name: name.trim() || 'Untitled Project',
    type,
    description:
      description ||
      (customFiles && fileKeys.length === 1
        ? `Single file workspace (${fileKeys[0]})`
        : type === 'html'
        ? 'HTML, CSS, and JavaScript web project'
        : type === 'php'
        ? 'PHP 8.3 dynamic website & instant script'
        : type === 'python'
        ? 'Python 3 local script with module imports'
        : 'Empty workspace'),
    createdAt: now,
    updatedAt: now,
    entryFile,
    lastOpenedFile: entryFile,
  };

  const all = readAllProjectMeta();
  all.unshift(meta);
  writeAllProjectMeta(all);
  return meta;
}

export function seedDefaultProjectsIfEmpty(): void {
  ensureWorkspaceRoot();
  const existing = readAllProjectMeta();
  if (existing.length > 0) return;

  createProjectOnDisk(
    'Pixel Web Demo',
    'html',
    'Multi-page HTML, CSS, and JavaScript starter with responsive styling.'
  );
  createProjectOnDisk(
    'PHP Local Site',
    'php',
    'Real PHP 8.3 site with sessions, GET/POST handling, and instant mode test.'
  );
  createProjectOnDisk(
    'Python Starter',
    'python',
    'Python 3.11 script demonstrating local module imports and standard library.'
  );
}
