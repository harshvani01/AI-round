#!/usr/bin/env node
// Runs the hidden checks of an exercise against your practice copy. They run in a temporary copy of
// your project, so nothing in your folder changes. Use it when you are done, like a hidden test suite.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { copyProject, findPython, listExercises, readManifest, select } from './_lib.mjs';

const USAGE = `Usage: node scripts/check.mjs <exercise> [options]

Runs the hidden checks (NN-name/checks/) against your practice copy. Finish the exercise first.

Options:
  --dir <path>   your project (default: ~/ai-round-practice/<folder>, made by practice.mjs)
  --pr <n>       review exercises: check the fix for pull request n, on the branch you have checked out
  -h, --help     show this help`;

function fail(message, code = 2) {
  console.error(message);
  process.exit(code);
}

function parseArgs(argv) {
  const opts = { dir: null, pr: null, filters: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dir') opts.dir = resolve(argv[++i] ?? fail('--dir needs a path'));
    else if (arg === '--pr') {
      opts.pr = Number(argv[++i]);
      if (!Number.isInteger(opts.pr)) fail('--pr needs a number');
    } else if (arg === '-h' || arg === '--help') {
      console.log(USAGE);
      process.exit(0);
    } else if (arg.startsWith('-')) fail(`Unknown option: ${arg}\n\n${USAGE}`);
    else opts.filters.push(arg);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const chosen = opts.filters.length === 1 ? select(listExercises(), opts.filters) : [];
  if (chosen.length !== 1) fail(`Name exactly one exercise.\n\n${USAGE}`);

  const [{ slug, dir }] = chosen;
  const manifest = readManifest(dir);
  if (!manifest.checks) {
    const withChecks = listExercises().filter((exercise) => existsSync(join(exercise.dir, 'checks'))).map((exercise) => exercise.slug);
    fail(`${slug} has no hidden checks: its own test suite is the whole check.\nExercises that have them: ${withChecks.join(', ')}`);
  }
  const numbers = (manifest.pullRequests ?? []).map((pr) => Number.parseInt(pr.name, 10));
  if (numbers.length && !numbers.includes(opts.pr)) fail(`${slug} is a review exercise: add --pr <n> (${numbers.join(', ')}).`);
  if (!numbers.length && opts.pr !== null) fail(`${slug} has no pull requests: leave out --pr.`);

  const project = opts.dir ?? join(homedir(), 'ai-round-practice', slug);
  if (!existsSync(project)) fail(`No project at ${project}\nCreate one with: node scripts/practice.mjs ${Number(slug.slice(0, 2))}   (or pass --dir)`);
  const python = manifest.runtime === 'python' ? findPython() : null;
  if (manifest.runtime === 'python' && !python) fail('Python 3.9+ was not found. Install it or set $PYTHON.');

  const temp = mkdtempSync(join(tmpdir(), 'ai-round-check-'));
  let status;
  try {
    const copy = join(temp, 'project');
    copyProject(project, copy);
    cpSync(join(dir, 'checks'), join(copy, 'checks'), { recursive: true });
    console.log(`Hidden checks for ${slug}${opts.pr ? `, pull request ${opts.pr}` : ''}\nproject: ${project}\n`);
    if (python) {
      const args = [...python.pre, '-B', '-m', 'unittest', 'discover', '-s', 'checks', '-v'];
      ({ status } = spawnSync(python.cmd, args, { cwd: copy, stdio: 'inherit' }));
    } else {
      const files = opts.pr ? `checks/pr-${opts.pr}.test.js` : 'checks/*.test.js';
      ({ status } = spawnSync(process.execPath, ['--test', files], { cwd: copy, stdio: 'inherit' }));
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  console.log(status === 0 ? '\nAll hidden checks pass.' : '\nSome hidden checks fail. Read the messages, or compare with SOLUTION.md.');
  process.exit(status === 0 ? 0 : 1);
}

main();
