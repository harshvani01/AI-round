#!/usr/bin/env node
// Creates a clean, starter-only practice copy of an exercise OUTSIDE this repo, so the AI assistant
// you open there cannot see solution/ or SOLUTION.md. The task text is written next to the project.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { findPython, listExercises, npmInstall, readManifest, root, select } from './_lib.mjs';

const USAGE = `Usage: node scripts/practice.mjs [exercise ...] [options]

Without an exercise it lists them. An exercise can be a number (3) or part of its folder name (maze).

Creates <out>/<folder>/ (the starter project, with its own git history) and <out>/<folder>-TASK.md
(the question without hints). Open the project folder in your editor / AI tool, not this repo.

Options:
  --out <dir>    where to create the copy (default: ~/ai-round-practice, must be outside this repo)
  --reset        delete a previous attempt for the same exercise and start fresh
  --no-install   skip npm install for exercises that have dependencies
  --no-git       do not create a git repository in the copy
  -h, --help     show this help`;

function parseArgs(argv) {
  const opts = { out: join(homedir(), 'ai-round-practice'), reset: false, install: true, git: true, filters: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out') opts.out = resolve(argv[++i] ?? '');
    else if (arg === '--reset') opts.reset = true;
    else if (arg === '--no-install') opts.install = false;
    else if (arg === '--no-git') opts.git = false;
    else if (arg === '-h' || arg === '--help') {
      console.log(USAGE);
      process.exit(0);
    } else if (arg.startsWith('-')) {
      console.error(`Unknown option: ${arg}\n\n${USAGE}`);
      process.exit(2);
    } else opts.filters.push(arg);
  }
  return opts;
}

function printList(exercises) {
  console.log('Exercises (run: node scripts/practice.mjs <number or name>)\n');
  const rows = exercises.map(({ slug, dir }) => {
    try {
      return { slug, m: readManifest(dir) };
    } catch {
      return { slug, m: null }; // manifest missing: show the folder only
    }
  });
  const widest = (pick) => Math.max(0, ...rows.filter((r) => r.m).map((r) => pick(r.m).length));
  const titleW = widest((m) => m.title);
  const runtimeW = widest((m) => m.runtime);
  const levelW = widest((m) => m.difficulty);
  for (const { slug, m } of rows) {
    const number = slug.slice(0, 2);
    if (!m) {
      console.log(`  ${number}  ${slug}`);
      continue;
    }
    const time = `${String(m.timeBoxMinutes).padStart(3)} min`;
    const modeled = m.modeledOn.length > 70 ? `${m.modeledOn.slice(0, 67)}...` : m.modeledOn;
    console.log(
      `  ${number}  ${m.title.padEnd(titleW)}  ${m.runtime.padEnd(runtimeW)}  ${m.difficulty.padEnd(levelW)}  ${time}  ${modeled}`,
    );
  }
}

function practiceTask(readme) {
  return `${readme
    .replace(/<details>[\s\S]*?<\/details>\s*/gi, '')
    .replace(/^>\s*Stuck or done\?.*$/gim, '')
    .trimEnd()}\n\n---\nPractice copy: the hints and the full approach live in the repo (README.md and SOLUTION.md of this exercise). Peek only when you are stuck or done.\n`;
}

function git(dir, args) {
  return spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
}

function initGit(dir) {
  if (git(dir, ['init', '-q', '-b', 'main']).status !== 0 && git(dir, ['init', '-q']).status !== 0) return false;
  const hasIdentity = git(dir, ['config', 'user.name']).stdout.trim() && git(dir, ['config', 'user.email']).stdout.trim();
  const identity = hasIdentity ? [] : ['-c', 'user.name=AI-round practice', '-c', 'user.email=practice@example.invalid'];
  git(dir, ['add', '-A']);
  return git(dir, [...identity, 'commit', '-q', '-m', 'Starting point']).status === 0;
}

function prepare(exercise, opts, python) {
  const manifest = readManifest(exercise.dir);
  const project = join(opts.out, exercise.slug);
  const taskFile = join(opts.out, `${exercise.slug}-TASK.md`);

  if (existsSync(project) || existsSync(taskFile)) {
    if (!opts.reset) {
      throw new Error(`${project} already exists. Use --reset to delete the previous attempt and start fresh.`);
    }
    rmSync(project, { recursive: true, force: true });
    rmSync(taskFile, { force: true });
  }

  mkdirSync(opts.out, { recursive: true });
  const ignored = new Set(['node_modules', '__pycache__', '.pytest_cache']);
  cpSync(join(exercise.dir, 'starter'), project, {
    recursive: true,
    filter: (source) => !ignored.has(basename(source)) && !source.endsWith('.pyc'),
  });
  writeFileSync(join(project, '.gitignore'), '__pycache__/\n*.pyc\nnode_modules/\n.pytest_cache/\n');
  writeFileSync(taskFile, practiceTask(readFileSync(join(exercise.dir, 'README.md'), 'utf8')));

  if (manifest.install && opts.install) {
    console.log(`Installing dependencies for ${exercise.slug} ...`);
    const install = npmInstall(project);
    if (install.status !== 0) console.warn('npm install failed; run it yourself inside the project folder.');
  }
  const versioned = opts.git && initGit(project);

  const run = manifest.runtime === 'python'
    ? `${python ? [python.cmd, ...python.pre].join(' ') : 'python'} -m unittest discover -s tests -v`
    : 'node --test "test/*.test.js"';
  console.log(`
${manifest.title} - ${manifest.timeBoxMinutes} min, ${manifest.difficulty}, modeled on: ${manifest.modeledOn}

  project : ${project}   <- open THIS folder in your editor / AI tool
  task    : ${taskFile}   <- read it yourself; give the assistant only what you would tell a colleague

  run tests : cd "${project}"; ${run}
  start     : ${manifest.starter.total} tests, ${manifest.starter.failing} failing${versioned ? '\n  your diff : git diff   (the starting point is already committed)' : ''}

Start a ${manifest.timeBoxMinutes}-minute timer. When it ends, compare with SOLUTION.md in the repo.
`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rel = relative(root, opts.out);
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
    console.error(`--out must be outside this repository (the assistant could read solution/ otherwise): ${opts.out}`);
    process.exit(2);
  }

  const all = listExercises();
  if (opts.filters.length === 0) {
    printList(all);
    return;
  }
  const chosen = select(all, opts.filters);
  if (chosen.length === 0) {
    console.error(`No exercise matches: ${opts.filters.join(', ')}\n`);
    printList(all);
    process.exit(2);
  }

  const python = chosen.some(({ dir }) => readManifest(dir).runtime === 'python') ? findPython() : null;
  try {
    for (const exercise of chosen) prepare(exercise, opts, python);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

main();
