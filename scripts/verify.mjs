#!/usr/bin/env node
// Verifies the exercises in this repo: layout, manifest, test counts (starter vs solution),
// identical tests, links. Exit code 1 if any check fails.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { findPython, listExercises, npmInstall, readManifest, root, select } from './_lib.mjs';

const USAGE = `Usage: node scripts/verify.mjs [exercise ...] [options]

Checks required files, manifest, test counts for starter and solution, identical tests and
markdown links. An exercise can be given as a number (3) or part of its folder name (maze).

Options:
  --python <cmd>     Python command to use (default: auto-detect, also reads $PYTHON)
  --py39             also run the Python exercises on Python 3.9 through uv
  --structure-only   do not run any tests
  --verbose          print the tail of the runner output when a run fails
  -h, --help         show this help`;

const TIMEOUT_MS = 180_000;
const SLOW_SECONDS = 30;
const SKIPPED_DIRS = new Set(['__pycache__', 'node_modules', '.pytest_cache', '.git']);
const GIVEAWAY = /\b(bug|bugs|buggy|fixme|hack|wrong|broken|off[- ]by[- ]one|should be|should return|incorrect|mistake|oops)\b/i;

function parseArgs(argv) {
  const opts = { python: undefined, py39: false, structureOnly: false, verbose: false, filters: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--python') opts.python = argv[++i];
    else if (arg === '--py39') opts.py39 = true;
    else if (arg === '--structure-only') opts.structureOnly = true;
    else if (arg === '--verbose') opts.verbose = true;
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

function walkFiles(dir) {
  const files = [];
  for (const name of readdirSync(dir).sort()) {
    if (SKIPPED_DIRS.has(name) || name.endsWith('.pyc')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walkFiles(path));
    else files.push(path);
  }
  return files;
}

const posix = (p) => p.replaceAll('\\', '/');

function treeHashes(dir) {
  const hashes = new Map();
  for (const file of walkFiles(dir)) {
    hashes.set(posix(relative(dir, file)), createHash('sha256').update(readFileSync(file)).digest('hex'));
  }
  return hashes;
}

function diffTrees(starter, solution) {
  const problems = [];
  for (const [file, hash] of starter) {
    if (!solution.has(file)) problems.push(`only in starter: ${file}`);
    else if (solution.get(file) !== hash) problems.push(`differs: ${file}`);
  }
  for (const file of solution.keys()) if (!starter.has(file)) problems.push(`only in solution: ${file}`);
  return problems;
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

function runSuite(runtime, dir, python, py39) {
  const started = Date.now();
  const common = { cwd: dir, encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 };
  let result;
  if (runtime === 'python') {
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' };
    const unittest = ['-B', '-m', 'unittest', 'discover', '-s', 'tests'];
    result = py39
      ? spawnSync('uv', ['run', '--no-project', '--python', '3.9', 'python', ...unittest], { ...common, env })
      : spawnSync(python.cmd, [...python.pre, ...unittest], { ...common, env });
  } else {
    result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'test/*.test.js'], common);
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

function brokenLinks(file) {
  const text = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  const broken = [];
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1];
    if (/^(https?:|mailto:|#)/i.test(target)) continue;
    const path = decodeURIComponent(target.split('#')[0]);
    if (path && !existsSync(resolve(dirname(file), path))) broken.push(target);
  }
  return broken;
}

function giveawayComments(starterDir, testDirName) {
  const hits = [];
  for (const file of walkFiles(starterDir)) {
    if (!['.py', '.js', '.mjs', '.cjs', '.ts'].includes(extname(file))) continue;
    const rel = posix(relative(starterDir, file));
    if (rel.startsWith(`${testDirName}/`)) continue;
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .forEach((line, index) => {
        const comment = /(?:^|\s)(?:#|\/\/)\s?(.*)$/.exec(line);
        if (comment && GIVEAWAY.test(comment[1])) hits.push(`${rel}:${index + 1}: ${line.trim()}`);
      });
  }
  return hits;
}

function validateManifest(manifest, slug) {
  const problems = [];
  const isCount = (n) => Number.isInteger(n) && n >= 0;
  if (manifest.slug !== slug) problems.push(`slug is "${manifest.slug}", expected "${slug}"`);
  for (const key of ['title', 'modeledOn', 'difficulty']) {
    if (typeof manifest[key] !== 'string' || !manifest[key].trim()) problems.push(`${key} must be a non-empty string`);
  }
  if (!['python', 'node'].includes(manifest.runtime)) problems.push('runtime must be "python" or "node"');
  if (!Number.isInteger(manifest.timeBoxMinutes) || manifest.timeBoxMinutes <= 0) problems.push('timeBoxMinutes must be a positive integer');
  if (!Array.isArray(manifest.skills) || manifest.skills.length === 0) problems.push('skills must be a non-empty array');
  if (typeof manifest.install !== 'boolean') problems.push('install must be a boolean');
  for (const side of ['starter', 'solution']) {
    const entry = manifest[side];
    if (!entry || !isCount(entry.total) || !isCount(entry.failing)) problems.push(`${side} needs integer total and failing`);
  }
  if (problems.length === 0) {
    if (manifest.solution.failing !== 0) problems.push('solution.failing must be 0');
    if (manifest.starter.total !== manifest.solution.total) problems.push('starter.total must equal solution.total');
    if (manifest.starter.failing === 0) problems.push('starter.failing must be greater than 0');
    if (manifest.starter.failing > manifest.starter.total) problems.push('starter.failing exceeds starter.total');
  }
  return problems;
}

class Report {
  constructor(title) {
    this.title = title;
    this.lines = [];
    this.failures = 0;
    this.warnings = 0;
  }
  add(level, name, detail = '') {
    if (level === 'FAIL') this.failures++;
    if (level === 'WARN') this.warnings++;
    this.lines.push({ level, name, detail });
  }
  print() {
    console.log(`\n${this.title}`);
    for (const { level, name, detail } of this.lines) {
      console.log(`  ${level.padEnd(4)}  ${name.padEnd(17)} ${detail}`);
    }
  }
}

function verifyExercise(exercise, opts, python) {
  const { slug, dir } = exercise;
  let manifest = null;
  const report = new Report(slug);

  const required = ['README.md', 'SOLUTION.md', 'manifest.json', 'starter', 'solution'];
  const missing = required.filter((name) => !existsSync(join(dir, name)));
  if (missing.length) {
    report.add('FAIL', 'files', `missing: ${missing.join(', ')}`);
    return report;
  }
  report.add('OK', 'files', required.join(' '));

  try {
    manifest = readManifest(dir);
  } catch (error) {
    report.add('FAIL', 'manifest', `cannot parse manifest.json: ${error.message}`);
    return report;
  }
  const problems = validateManifest(manifest, slug);
  if (problems.length) {
    report.add('FAIL', 'manifest', problems.join('; '));
    return report;
  }
  report.title = `${slug}  (${manifest.runtime}, ${manifest.timeBoxMinutes} min, ${manifest.difficulty})`;
  report.add('OK', 'manifest', `starter ${manifest.starter.total}/${manifest.starter.failing} failing, solution ${manifest.solution.total}/0`);

  const testDirName = manifest.runtime === 'python' ? 'tests' : 'test';
  const starterTests = join(dir, 'starter', testDirName);
  const solutionTests = join(dir, 'solution', testDirName);
  if (!existsSync(starterTests) || !existsSync(solutionTests)) {
    report.add('FAIL', 'tests', `both starter and solution need a ${testDirName}/ folder`);
  } else {
    const differences = diffTrees(treeHashes(starterTests), treeHashes(solutionTests));
    if (differences.length) report.add('FAIL', 'tests identical', differences.join('; '));
    else report.add('OK', 'tests identical', `${treeHashes(starterTests).size} files byte-identical`);
  }

  const hits = giveawayComments(join(dir, 'starter'), testDirName);
  if (hits.length) report.add('WARN', 'starter comments', `${hits.length} comment(s) may give a bug away: ${hits.slice(0, 3).join(' | ')}`);

  const readme = readFileSync(join(dir, 'README.md'), 'utf8');
  const mentions = (n) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(readme);
  if (!mentions(manifest.starter.total) || !mentions(manifest.starter.failing)) {
    report.add('WARN', 'README numbers', `README does not mention ${manifest.starter.total} tests / ${manifest.starter.failing} failing`);
  }
  const bad = [...brokenLinks(join(dir, 'README.md')), ...brokenLinks(join(dir, 'SOLUTION.md'))];
  if (bad.length) report.add('FAIL', 'links', `broken: ${bad.join(', ')}`);
  else report.add('OK', 'docs', 'README and SOLUTION links resolve');

  if (opts.structureOnly) return report;

  if (manifest.runtime === 'node' && manifest.install) {
    for (const side of ['starter', 'solution']) {
      const projectDir = join(dir, side);
      if (existsSync(join(projectDir, 'node_modules'))) continue;
      const install = npmInstall(projectDir);
      if (install.status !== 0) report.add('FAIL', `npm ${side}`, `install failed: ${(install.stderr ?? '').trim().split('\n').slice(-3).join(' ')}`);
    }
  }

  const runs = [{ side: 'starter', py39: false }, { side: 'solution', py39: false }];
  if (opts.py39 && manifest.runtime === 'python') runs.push({ side: 'starter', py39: true }, { side: 'solution', py39: true });

  for (const { side, py39 } of runs) {
    const label = py39 ? `${side} (3.9)` : side;
    const expected = manifest[side];
    const run = runSuite(manifest.runtime, join(dir, side), python, py39);
    if (run.error) {
      report.add('FAIL', label, run.error);
      if (opts.verbose) console.log(run.output.split('\n').slice(-30).join('\n'));
      continue;
    }
    const summary = `${run.total} tests, ${run.failing} failing [${run.seconds.toFixed(1)}s]`;
    if (run.total !== expected.total || run.failing !== expected.failing) {
      report.add('FAIL', label, `${summary}; manifest says ${expected.total} tests, ${expected.failing} failing`);
      if (opts.verbose) console.log(run.output.split('\n').slice(-30).join('\n'));
    } else if (run.seconds > SLOW_SECONDS) {
      report.add('WARN', label, `${summary}; slower than ${SLOW_SECONDS}s`);
    } else {
      report.add('OK', label, summary);
    }
  }
  return report;
}

function verifyRepository(exercises) {
  const report = new Report('repository');
  const required = ['README.md', 'PLAYBOOK.md', 'LICENSE', '.gitignore', '.gitattributes', 'scripts/verify.mjs', 'scripts/practice.mjs'];
  const missing = required.filter((name) => !existsSync(join(root, name)));
  if (missing.length) report.add('FAIL', 'files', `missing: ${missing.join(', ')}`);
  else report.add('OK', 'files', required.join(' '));

  if (existsSync(join(root, 'README.md'))) {
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    const unlisted = exercises.filter(({ slug }) => !readme.includes(slug)).map(({ slug }) => slug);
    if (unlisted.length) report.add('FAIL', 'README index', `not listed in README.md: ${unlisted.join(', ')}`);
    else report.add('OK', 'README index', `all ${exercises.length} exercises listed`);
  }
  const bad = ['README.md', 'PLAYBOOK.md']
    .filter((name) => existsSync(join(root, name)))
    .flatMap((name) => brokenLinks(join(root, name)).map((link) => `${name} -> ${link}`));
  if (bad.length) report.add('FAIL', 'links', bad.join(', '));
  else report.add('OK', 'links', 'README and PLAYBOOK links resolve');
  if (existsSync(join(root, '.authoring'))) report.add('WARN', 'internal files', '.authoring/ is still present (git-ignored, delete it before publishing)');
  return report;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const exercises = select(listExercises(), opts.filters);
  if (exercises.length === 0) {
    console.error(opts.filters.length ? `No exercise matches: ${opts.filters.join(', ')}` : 'No exercises found.');
    process.exit(2);
  }

  const needsPython = !opts.structureOnly && exercises.some(({ dir }) => {
    try {
      return readManifest(dir).runtime === 'python';
    } catch {
      return false;
    }
  });
  const python = needsPython ? findPython(opts.python) : null;
  if (needsPython && !python) {
    console.error('Python 3.9+ was not found. Install it or pass --python <command> (or set $PYTHON).');
    process.exit(2);
  }
  if (python) console.log(`Using ${python.version} (${[python.cmd, ...python.pre].join(' ')}), Node ${process.version}`);

  const reports = exercises.map((exercise) => {
    const report = verifyExercise(exercise, opts, python);
    report.print();
    return report;
  });
  if (opts.filters.length === 0) {
    const report = verifyRepository(exercises);
    report.print();
    reports.push(report);
  }

  const failures = reports.reduce((sum, r) => sum + r.failures, 0);
  const warnings = reports.reduce((sum, r) => sum + r.warnings, 0);
  console.log(`\n${exercises.length} exercise(s) checked: ${failures} failure(s), ${warnings} warning(s)`);
  process.exit(failures ? 1 : 0);
}

main();
