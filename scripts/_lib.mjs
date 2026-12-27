import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const TIMEOUT_MS = 180_000;
const NOT_COPIED = new Set(['.git', 'node_modules', '__pycache__', '.pytest_cache']);

export function listExercises() {
  return readdirSync(root)
    .filter((name) => /^\d{2}-/.test(name) && statSync(join(root, name)).isDirectory())
    .sort()
    .map((slug) => ({ slug, dir: join(root, slug) }));
}

export function readManifest(dir) {
  return JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
}

export function matches(slug, query) {
  const q = query.toLowerCase();
  if (/^\d+$/.test(q)) return Number(slug.slice(0, 2)) === Number(q);
  return slug.toLowerCase().includes(q);
}

export function select(exercises, queries) {
  if (queries.length === 0) return exercises;
  return exercises.filter((ex) => queries.some((q) => matches(ex.slug, q)));
}

// Plain `python` is often the Microsoft Store stub on Windows, so every candidate must prove itself.
export function findPython(preferred) {
  const candidates = [];
  if (preferred) candidates.push(preferred.split(' '));
  if (process.env.PYTHON) candidates.push(process.env.PYTHON.split(' '));
  for (const name of ['python3.12', 'python3.13', 'python3.11', 'python3.10', 'python3.14', 'python3', 'python']) {
    candidates.push([name]);
  }
  if (process.platform === 'win32') candidates.push(['py', '-3']);

  for (const [cmd, ...pre] of candidates) {
    const result = spawnSync(cmd, [...pre, '--version'], { encoding: 'utf8' });
    const text = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    const match = /^Python (\d+)\.(\d+)/.exec(text);
    if (result.status === 0 && match && (Number(match[1]) > 3 || (Number(match[1]) === 3 && Number(match[2]) >= 9))) {
      return { cmd, pre, version: text };
    }
  }
  return null;
}

export function npmInstall(dir) {
  const command = existsSync(join(dir, 'package-lock.json')) ? 'ci' : 'install';
  return spawnSync('npm', [command, '--no-audit', '--no-fund'], {
    cwd: dir,
    encoding: 'utf8',
    shell: true,
    timeout: 600_000,
  });
}

export const testDirName = (runtime) => (runtime === 'python' ? 'tests' : 'test');

/** Copies a project without its git history, caches and installed packages. */
export function copyProject(from, to) {
  cpSync(from, to, {
    recursive: true,
    filter: (source) => !NOT_COPIED.has(basename(source)) && !source.endsWith('.pyc'),
  });
}

/** Pull requests of a review exercise: `prs/<name>.patch` with its description in `prs/<name>.md`. */
export function pullRequestFiles(projectDir) {
  const dir = join(projectDir, 'prs');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.patch'))
    .sort()
    .map((name) => {
      const id = name.slice(0, -'.patch'.length);
      return { name: id, number: Number.parseInt(id, 10), patch: join(dir, name), description: join(dir, `${id}.md`) };
    });
}

function parseUnittest(output) {
  const ran = /^Ran (\d+) tests? in /m.exec(output);
  if (!ran) return null;
  let failing = 0;
  const failed = /^FAILED \(([^)]*)\)\s*$/m.exec(output);
  if (failed) {
    for (const part of failed[1].split(',')) {
      const [key, value] = part.trim().split('=');
      if (['failures', 'errors', 'unexpected successes'].includes(key)) failing += Number(value);
    }
  }
  return { total: Number(ran[1]), failing };
}

function parseTap(output) {
  const count = (name) => {
    const match = new RegExp(`^# ${name} (\\d+)`, 'm').exec(output);
    return match ? Number(match[1]) : null;
  };
  const total = count('tests');
  if (total === null) return null;
  return { total, failing: (count('fail') ?? 0) + (count('cancelled') ?? 0) };
}

/**
 * Runs a test folder of a project and counts the results. `files` narrows a Node run to one file name.
 * Returns { total, failing, seconds, output } or { error, seconds, output }.
 */
export function runTests(runtime, dir, { folder = testDirName(runtime), files = '*.test.js', python, py39 = false } = {}) {
  const started = Date.now();
  const common = { cwd: dir, encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 };
  let result;
  if (runtime === 'python') {
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' };
    const unittest = ['-B', '-m', 'unittest', 'discover', '-s', folder];
    result = py39
      ? spawnSync('uv', ['run', '--no-project', '--python', '3.9', 'python', ...unittest], { ...common, env })
      : spawnSync(python.cmd, [...python.pre, ...unittest], { ...common, env });
  } else {
    result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', `${folder}/${files}`], common);
  }
  const seconds = (Date.now() - started) / 1000;
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  if (result.error) {
    const reason = result.error.code === 'ETIMEDOUT' ? `timed out after ${TIMEOUT_MS / 1000}s` : String(result.error);
    return { error: reason, seconds, output };
  }
  const counts = runtime === 'python' ? parseUnittest(output) : parseTap(output);
  if (!counts) return { error: 'could not read the test runner output', seconds, output };
  return { ...counts, seconds, output };
}
