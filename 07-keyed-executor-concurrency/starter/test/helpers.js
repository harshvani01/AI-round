import assert from 'node:assert/strict';
import { inspect } from 'node:util';

// One stack frame is enough to locate a failed assertion; keeps failure output short.
Error.stackTraceLimit = 1;

// Compares small values through their one-line rendering, so a failure reads as one
// short sentence instead of a multi-line diff.
const show = (value) => inspect(value, { breakLength: Infinity, depth: 2, sorted: true });

export function expectEqual(actual, expected, message = 'unexpected result') {
  const got = show(actual);
  const want = show(expected);
  if (got !== want) assert.fail(`${message}: got ${got}, want ${want}`);
}

export const tick = () => new Promise((resolve) => setImmediate(resolve));

// A few event-loop turns: every promise reaction that can fire, does. No timers involved.
export async function flush(turns = 3) {
  for (let i = 0; i < turns; i++) await tick();
}

// How many synchronous frames are on the call stack right now (async frames excluded).
export function callDepth(cap = 120) {
  const saved = Error.stackTraceLimit;
  Error.stackTraceLimit = cap;
  const holder = {};
  Error.captureStackTrace(holder);
  Error.stackTraceLimit = saved;
  return holder.stack.split('\n').filter((line) => /^\s+at (?!async )/.test(line)).length;
}

export function deferred() {
  const d = {};
  d.promise = new Promise((resolve, reject) => {
    d.resolve = resolve;
    d.reject = reject;
  });
  d.promise.catch(() => {});
  return d;
}

// Observes a promise without awaiting it, so a stuck promise fails an assertion
// instead of hanging the test.
export function track(promise, onSettle) {
  const state = { status: 'pending', value: undefined, error: undefined };
  promise.then(
    (value) => {
      state.status = 'fulfilled';
      state.value = value;
      onSettle?.(state);
    },
    (error) => {
      state.status = 'rejected';
      state.error = error;
      onSettle?.(state);
    },
  );
  return state;
}

export async function resolved(promise, label = 'job') {
  const state = track(promise);
  await flush();
  if (state.status === 'pending') assert.fail(`${label} never settled`);
  if (state.status === 'rejected') assert.fail(`${label} rejected: ${state.error?.message}`);
  return state.value;
}

export async function rejected(promise, label = 'job') {
  const state = track(promise);
  await flush();
  if (state.status === 'pending') assert.fail(`${label} never settled`);
  if (state.status === 'fulfilled') assert.fail(`${label} resolved with ${String(state.value)}`);
  return state.error;
}

export function snapshot(executor, ...fields) {
  const stats = executor.stats();
  return Object.fromEntries(fields.map((field) => [field, stats[field]]));
}

// Named jobs that start, then wait on a gate the test opens (or fails) on demand.
export function harness(executor) {
  const gates = new Map();
  const outcomes = new Map();
  const started = [];
  let active = 0;
  let maxActive = 0;

  return {
    started,
    get active() {
      return active;
    },
    get maxActive() {
      return maxActive;
    },
    submit(key, name) {
      const gate = deferred();
      gates.set(name, gate);
      const promise = executor.submit(key, async () => {
        started.push(name);
        active++;
        maxActive = Math.max(maxActive, active);
        try {
          return await gate.promise;
        } finally {
          active--;
        }
      });
      outcomes.set(name, track(promise));
      return outcomes.get(name);
    },
    release(name, value = name) {
      gates.get(name).resolve(value);
    },
    fail(name, error = new Error(`${name} failed`)) {
      gates.get(name).reject(error);
    },
    outcome: (name) => outcomes.get(name),
  };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Virtual time: sleep(ms) parks until advance() jumps to the earliest deadline.
export function createClock() {
  const timers = new Map();
  let now = 0;
  return {
    get now() {
      return now;
    },
    sleep(ms) {
      return new Promise((resolve) => {
        const at = now + ms;
        const list = timers.get(at);
        if (list) list.push(resolve);
        else timers.set(at, [resolve]);
      });
    },
    advance() {
      if (timers.size === 0) return false;
      let at = Infinity;
      for (const time of timers.keys()) if (time < at) at = time;
      const due = timers.get(at);
      timers.delete(at);
      now = at;
      for (const resolve of due) resolve();
      return true;
    },
  };
}

// Watches what the jobs themselves observe: same-key overlap or reordering, and the
// number of jobs in flight. Remembers only the first violation, as a short sentence.
export function createGauge(limit) {
  const lastSeq = new Map();
  const open = new Set();
  let active = 0;
  const gauge = {
    max: 0,
    entered: 0,
    left: 0,
    violation: null,
    enter(key, seq) {
      gauge.entered++;
      if (!gauge.violation && open.has(key)) {
        gauge.violation = `key ${key}: job #${seq} started while the previous one still ran`;
      }
      if (!gauge.violation && seq <= (lastSeq.get(key) ?? -1)) {
        gauge.violation = `key ${key}: job #${seq} started after job #${lastSeq.get(key)}`;
      }
      open.add(key);
      lastSeq.set(key, seq);
      active++;
      gauge.max = Math.max(gauge.max, active);
      if (!gauge.violation && active > limit) {
        gauge.violation = `${active} jobs running at once, the limit is ${limit}`;
      }
    },
    leave(key) {
      gauge.left++;
      open.delete(key);
      active--;
    },
  };
  return gauge;
}

// Pumps the event loop (and the virtual clock once it goes quiet) until done() is true.
// Returns 'done', 'stuck' (nothing can make progress) or 'timeout' (wall-clock guard).
export async function drive({ done, progress, clock, deadlineMs = 4000 }) {
  const startedAt = performance.now();
  let last = progress();
  let quiet = 0;
  for (;;) {
    await tick();
    if (done()) return 'done';
    if (performance.now() - startedAt > deadlineMs) return 'timeout';
    const seen = progress();
    if (seen !== last) {
      last = seen;
      quiet = 0;
    } else if (++quiet >= 3) {
      if (!clock?.advance()) return 'stuck';
      quiet = 0;
    }
  }
}
