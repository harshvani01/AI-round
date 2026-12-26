import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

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

export function testCommand(runtime) {
  return runtime === 'python' ? 'python -m unittest discover -s tests -v' : 'node --test "test/*.test.js"';
}
