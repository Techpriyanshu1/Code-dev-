import fs from 'fs';
import path from 'path';
import { getProjectDir, resolveSafeProjectPath } from './workspace.ts';
import { runPhpInstant, runPythonScript, getPhpVersion, getPythonVersion } from './runtimeEngines.ts';

export interface TerminalResult {
  stdout: string;
  stderr: string;
  cwd: string; // relative posix path within project, "" or "/" style displayed as "/workspace"
  clear?: boolean;
  exitCode: number;
}

function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaping) {
      cur += ch;
      escaping = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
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
        cur = '';
      }
      continue;
    }
    if (!quote && (ch === '|' || ch === '>')) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
      if (ch === '>' && input[i + 1] === '>') {
        tokens.push('>>');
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

function splitChainedCommands(input: string): Array<{ cmd: string; op: '&&' | ';' | null }> {
  const parts: Array<{ cmd: string; op: '&&' | ';' | null }> = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if ((ch === '"' || ch === "'") && input[i - 1] !== '\\') {
      quote = quote === ch ? null : quote === null ? ch : quote;
    }
    if (!quote && ch === '&' && input[i + 1] === '&') {
      parts.push({ cmd: cur.trim(), op: '&&' });
      cur = '';
      i++;
      continue;
    }
    if (!quote && ch === ';') {
      parts.push({ cmd: cur.trim(), op: ';' });
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim().length > 0) {
    parts.push({ cmd: cur.trim(), op: null });
  }
  return parts;
}

function normalizeRelCwd(rel: string): string {
  const posix = path.posix.normalize('/' + (rel || '').replace(/\\/g, '/')).replace(/^\/+/, '');
  return posix === '.' ? '' : posix;
}

function joinAndResolve(projectId: string, relCwd: string, target: string): { abs: string; rel: string } {
  const projectDir = getProjectDir(projectId);
  const raw = target.startsWith('/') ? target : path.posix.join('/', relCwd, target);
  const normalizedRel = normalizeRelCwd(raw);
  const abs = resolveSafeProjectPath(projectId, normalizedRel);
  if (abs !== projectDir && !abs.startsWith(projectDir + path.sep)) {
    throw new Error(`Permission denied: cannot access outside project workspace`);
  }
  return { abs, rel: normalizedRel };
}

export async function executeTerminalCommand(
  projectId: string,
  commandLine: string,
  currentRelCwd: string
): Promise<TerminalResult> {
  let cwd = normalizeRelCwd(currentRelCwd);
  const chains = splitChainedCommands(commandLine);
  let totalOut = '';
  let totalErr = '';
  let exitCode = 0;
  let shouldClear = false;

  for (const chain of chains) {
    if (!chain.cmd) continue;
    const res = await runSingleLineWithPipes(projectId, chain.cmd, cwd);
    cwd = res.cwd;
    if (res.clear) {
      shouldClear = true;
      totalOut = '';
      totalErr = '';
    } else {
      if (res.stdout) totalOut += res.stdout;
      if (res.stderr) totalErr += res.stderr;
    }
    exitCode = res.exitCode;
    if (chain.op === '&&' && exitCode !== 0) break;
  }

  return {
    stdout: totalOut,
    stderr: totalErr,
    cwd,
    clear: shouldClear,
    exitCode,
  };
}

async function runSingleLineWithPipes(
  projectId: string,
  line: string,
  cwd: string
): Promise<TerminalResult> {
  const tokens = tokenizeCommand(line);
  if (tokens.length === 0) return { stdout: '', stderr: '', cwd, exitCode: 0 };

  // Handle redirection (> / >>) at end of command line
  let redirectMode: 'write' | 'append' | null = null;
  let redirectTarget: string | null = null;
  const pipeSegments: string[][] = [];
  let curSeg: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '|') {
      pipeSegments.push(curSeg);
      curSeg = [];
    } else if (t === '>' || t === '>>') {
      redirectMode = t === '>>' ? 'append' : 'write';
      redirectTarget = tokens[i + 1] || null;
      break;
    } else {
      curSeg.push(t);
    }
  }
  if (curSeg.length > 0) pipeSegments.push(curSeg);

  let stdin = '';
  let lastRes: TerminalResult = { stdout: '', stderr: '', cwd, exitCode: 0 };

  for (const seg of pipeSegments) {
    lastRes = await runBuiltin(projectId, seg, lastRes.cwd, stdin);
    stdin = lastRes.stdout;
  }

  if (redirectMode && redirectTarget) {
    try {
      const { abs } = joinAndResolve(projectId, lastRes.cwd, redirectTarget);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      if (redirectMode === 'append') {
        fs.appendFileSync(abs, lastRes.stdout, 'utf-8');
      } else {
        fs.writeFileSync(abs, lastRes.stdout, 'utf-8');
      }
      lastRes.stdout = '';
    } catch (err) {
      lastRes.stderr += `${err instanceof Error ? err.message : String(err)}\n`;
      lastRes.exitCode = 1;
    }
  }

  return lastRes;
}

async function runBuiltin(
  projectId: string,
  argv: string[],
  cwd: string,
  stdin: string
): Promise<TerminalResult> {
  const cmd = argv[0];
  const args = argv.slice(1);
  const projectDir = getProjectDir(projectId);

  const ok = (stdout = '', nextCwd = cwd): TerminalResult => ({
    stdout,
    stderr: '',
    cwd: nextCwd,
    exitCode: 0,
  });
  const fail = (msg: string, code = 1): TerminalResult => ({
    stdout: '',
    stderr: msg.endsWith('\n') ? msg : `${msg}\n`,
    cwd,
    exitCode: code,
  });

  try {
    switch (cmd) {
      case 'clear':
        return { stdout: '', stderr: '', cwd, clear: true, exitCode: 0 };

      case 'help':
        return ok(
          [
            'Code Dev Workspace Shell — Real filesystem & runtime commands:',
            '  Files:   pwd, ls [-la], cd <dir>, mkdir [-p] <dir>, touch <file>, cat <file>',
            '           echo <text>, cp <src> <dst>, mv <src> <dst>, rm [-r] <target>',
            '  Search:  find [path], grep <pattern> <file>, head [-n N], tail [-n N]',
            '  System:  clear, whoami, date, env, which <cmd>, help',
            '  Runners: python <file.py> | python3 <file.py> | php <file.php>',
            '  Shell:   Supports quoting, pipes (|), redirection (> / >>), chaining (&& / ;)',
            '  Note:    This is the isolated Code Dev app shell (no root / no arbitrary OS binaries).',
            '',
          ].join('\n')
        );

      case 'pwd':
        return ok(`/workspace${cwd ? '/' + cwd : ''}\n`);

      case 'whoami':
        return ok('codedev\n');

      case 'date':
        return ok(`${new Date().toString()}\n`);

      case 'env':
        return ok(
          [
            `USER=codedev`,
            `HOME=/workspace`,
            `PWD=/workspace${cwd ? '/' + cwd : ''}`,
            `PROJECT_ID=${projectId}`,
            `SHELL=/codedev/shell`,
            `LANG=C.UTF-8`,
            `MODE=isolated-workspace`,
            '',
          ].join('\n')
        );

      case 'which': {
        const target = args[0];
        if (!target) return fail('which: missing command argument');
        const map: Record<string, string> = {
          python: '/usr/bin/python3',
          python3: '/usr/bin/python3',
          php: 'embedded://php-wasm/8.3',
          pwd: 'shell builtin',
          ls: 'shell builtin',
          cd: 'shell builtin',
          mkdir: 'shell builtin',
          touch: 'shell builtin',
          cat: 'shell builtin',
          echo: 'shell builtin',
          cp: 'shell builtin',
          mv: 'shell builtin',
          rm: 'shell builtin',
          find: 'shell builtin',
          grep: 'shell builtin',
          head: 'shell builtin',
          tail: 'shell builtin',
          clear: 'shell builtin',
        };
        if (map[target]) return ok(`${map[target]}\n`);
        return fail(`${target} not found`);
      }

      case 'echo':
        return ok(`${args.join(' ')}\n`);

      case 'cd': {
        const target = args[0] || '/';
        const resolved = joinAndResolve(projectId, cwd, target);
        if (!fs.existsSync(resolved.abs)) return fail(`cd: ${target}: No such file or directory`);
        if (!fs.statSync(resolved.abs).isDirectory()) return fail(`cd: ${target}: Not a directory`);
        return ok('', resolved.rel);
      }

      case 'ls': {
        const flags = args.filter((a) => a.startsWith('-')).join('');
        const targetArg = args.find((a) => !a.startsWith('-')) || '.';
        const showAll = flags.includes('a');
        const longFmt = flags.includes('l');
        const { abs } = joinAndResolve(projectId, cwd, targetArg);
        if (!fs.existsSync(abs)) return fail(`ls: cannot access '${targetArg}': No such file or directory`);
        const st = fs.statSync(abs);
        if (!st.isDirectory()) {
          return ok(longFmt ? `-rw-r--r-- ${String(st.size).padStart(7)} ${path.basename(abs)}\n` : `${path.basename(abs)}\n`);
        }
        const entries = fs
          .readdirSync(abs, { withFileTypes: true })
          .filter((e) => showAll || !e.name.startsWith('.'))
          .sort((a, b) => a.name.localeCompare(b.name));
        if (longFmt) {
          const lines = entries.map((e) => {
            const est = fs.statSync(path.join(abs, e.name));
            const perm = e.isDirectory() ? 'drwxr-xr-x' : '-rw-r--r--';
            const dt = est.mtime.toISOString().slice(0, 16).replace('T', ' ');
            return `${perm} ${String(est.size).padStart(8)} ${dt} ${e.name}${e.isDirectory() ? '/' : ''}`;
          });
          return ok(lines.length ? lines.join('\n') + '\n' : '');
        }
        return ok(
          entries.length
            ? entries.map((e) => `${e.name}${e.isDirectory() ? '/' : ''}`).join('  ') + '\n'
            : ''
        );
      }

      case 'mkdir': {
        const targets = args.filter((a) => !a.startsWith('-'));
        if (targets.length === 0) return fail('mkdir: missing operand');
        for (const t of targets) {
          const { abs } = joinAndResolve(projectId, cwd, t);
          fs.mkdirSync(abs, { recursive: true });
        }
        return ok('');
      }

      case 'touch': {
        if (args.length === 0) return fail('touch: missing file operand');
        for (const t of args) {
          const { abs } = joinAndResolve(projectId, cwd, t);
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          if (fs.existsSync(abs)) {
            const now = new Date();
            fs.utimesSync(abs, now, now);
          } else {
            fs.writeFileSync(abs, '', 'utf-8');
          }
        }
        return ok('');
      }

      case 'cat': {
        if (args.length === 0) return ok(stdin);
        let out = '';
        for (const t of args) {
          const { abs } = joinAndResolve(projectId, cwd, t);
          if (!fs.existsSync(abs)) return fail(`cat: ${t}: No such file or directory`);
          if (fs.statSync(abs).isDirectory()) return fail(`cat: ${t}: Is a directory`);
          out += fs.readFileSync(abs, 'utf-8');
        }
        return ok(out.endsWith('\n') || out === '' ? out : out + '\n');
      }

      case 'cp': {
        const srcs = args.filter((a) => !a.startsWith('-'));
        if (srcs.length < 2) return fail('cp: missing destination file operand');
        const from = joinAndResolve(projectId, cwd, srcs[0]);
        let to = joinAndResolve(projectId, cwd, srcs[1]);
        if (!fs.existsSync(from.abs)) return fail(`cp: cannot stat '${srcs[0]}': No such file or directory`);
        if (fs.existsSync(to.abs) && fs.statSync(to.abs).isDirectory()) {
          to = joinAndResolve(projectId, to.rel, path.basename(from.abs));
        }
        fs.cpSync(from.abs, to.abs, { recursive: true });
        return ok('');
      }

      case 'mv': {
        if (args.length < 2) return fail('mv: missing destination file operand');
        const from = joinAndResolve(projectId, cwd, args[0]);
        let to = joinAndResolve(projectId, cwd, args[1]);
        if (!fs.existsSync(from.abs)) return fail(`mv: cannot stat '${args[0]}': No such file or directory`);
        if (from.abs === projectDir) return fail('mv: cannot move workspace root');
        if (fs.existsSync(to.abs) && fs.statSync(to.abs).isDirectory()) {
          to = joinAndResolve(projectId, to.rel, path.basename(from.abs));
        }
        fs.mkdirSync(path.dirname(to.abs), { recursive: true });
        fs.renameSync(from.abs, to.abs);
        return ok('');
      }

      case 'rm': {
        const flags = args.filter((a) => a.startsWith('-')).join('');
        const targets = args.filter((a) => !a.startsWith('-'));
        if (targets.length === 0) return fail('rm: missing operand');
        const recursive = flags.includes('r') || flags.includes('R');
        const force = flags.includes('f');
        for (const t of targets) {
          const { abs } = joinAndResolve(projectId, cwd, t);
          if (abs === projectDir) return fail('rm: refusing to remove workspace root');
          if (!fs.existsSync(abs)) {
            if (force) continue;
            return fail(`rm: cannot remove '${t}': No such file or directory`);
          }
          const st = fs.statSync(abs);
          if (st.isDirectory() && !recursive) {
            return fail(`rm: cannot remove '${t}': Is a directory (use -r)`);
          }
          fs.rmSync(abs, { recursive, force });
        }
        return ok('');
      }

      case 'find': {
        const targetArg = args[0] || '.';
        const { abs, rel } = joinAndResolve(projectId, cwd, targetArg);
        if (!fs.existsSync(abs)) return fail(`find: '${targetArg}': No such file or directory`);
        const out: string[] = [];
        const walk = (d: string, p: string) => {
          out.push(p || '.');
          if (fs.statSync(d).isDirectory()) {
            for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
              if (entry.name.startsWith('.codedev-')) continue;
              walk(path.join(d, entry.name), p ? `${p}/${entry.name}` : entry.name);
            }
          }
        };
        walk(abs, targetArg === '.' ? '.' : rel);
        return ok(out.join('\n') + '\n');
      }

      case 'grep': {
        const pattern = args[0];
        if (!pattern) return fail('grep: missing pattern');
        const regex = new RegExp(pattern, 'i');
        const fileArg = args[1];
        if (!fileArg) {
          const lines = stdin.split('\n').filter((l) => regex.test(l));
          return ok(lines.length ? lines.join('\n') + '\n' : '');
        }
        const { abs } = joinAndResolve(projectId, cwd, fileArg);
        if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
          return fail(`grep: ${fileArg}: No such file`);
        }
        const matches = fs
          .readFileSync(abs, 'utf-8')
          .split('\n')
          .map((l, idx) => ({ line: l, n: idx + 1 }))
          .filter((x) => regex.test(x.line))
          .map((x) => `${x.n}: ${x.line}`);
        return ok(matches.length ? matches.join('\n') + '\n' : '');
      }

      case 'head': {
        let count = 10;
        let fileArg: string | undefined;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '-n' && args[i + 1]) {
            count = Math.max(1, parseInt(args[i + 1], 10) || 10);
            i++;
          } else if (!args[i].startsWith('-')) {
            fileArg = args[i];
          }
        }
        const content = fileArg
          ? fs.readFileSync(joinAndResolve(projectId, cwd, fileArg).abs, 'utf-8')
          : stdin;
        const out = content.split('\n').slice(0, count).join('\n');
        return ok(out ? out + '\n' : '');
      }

      case 'tail': {
        let count = 10;
        let fileArg: string | undefined;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '-n' && args[i + 1]) {
            count = Math.max(1, parseInt(args[i + 1], 10) || 10);
            i++;
          } else if (!args[i].startsWith('-')) {
            fileArg = args[i];
          }
        }
        const content = fileArg
          ? fs.readFileSync(joinAndResolve(projectId, cwd, fileArg).abs, 'utf-8')
          : stdin;
        const lines = content.replace(/\n$/, '').split('\n');
        const out = lines.slice(-count).join('\n');
        return ok(out ? out + '\n' : '');
      }

      case 'python':
      case 'python3': {
        if (args[0] === '--version' || args[0] === '-V') {
          const ver = await getPythonVersion();
          return ok(`Python ${ver}\n`);
        }
        if (args[0] === '-c' && args[1] !== undefined) {
          const res = await runPythonScript({
            projectId,
            code: args[1],
            args: args.slice(2),
          });
          return { stdout: res.stdout, stderr: res.stderr, cwd, exitCode: res.exitCode ?? 0 };
        }
        if (args.length === 0) {
          return ok('Python interactive console is available via the Editor -> Run or `python3 -c "..."`.\n');
        }
        const { rel } = joinAndResolve(projectId, cwd, args[0]);
        const res = await runPythonScript({
          projectId,
          filePath: rel,
          args: args.slice(1),
        });
        return { stdout: res.stdout, stderr: res.stderr, cwd, exitCode: res.exitCode ?? 0 };
      }

      case 'php': {
        if (args[0] === '-v' || args[0] === '--version') {
          const ver = await getPhpVersion();
          return ok(`PHP ${ver} (embedded WebAssembly runtime)\n`);
        }
        if (args[0] === '-r' && args[1] !== undefined) {
          const snippet = args[1].trim().startsWith('<?') ? args[1] : `<?php ${args[1]} ?>`;
          const res = await runPhpInstant({ projectId, code: snippet });
          return { stdout: res.stdout, stderr: res.stderr, cwd, exitCode: res.exitCode ?? 0 };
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
