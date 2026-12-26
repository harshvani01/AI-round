import nodeAssert from 'node:assert/strict';
import { LRUCache } from '../src/index.js';
import './watchdog.js';

// Failure reports stay short: Node's own frames say nothing about the cache.
Error.stackTraceLimit = 5;

/** Drops the dump of the compared values and the frames of Node and of this file. */
function shorten(error) {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return error;
  const lines = error.stack.split('\n');
  const first = lines.findIndex((line) => /^\s+at /.test(line));
  if (first < 0) return error;
  const frames = lines.slice(first).filter((line) => !/node:|helpers\.js/.test(line));
  const short = new Error(error.message);
  short.stack = [...lines.slice(0, first), ...frames.slice(0, 3)].join('\n');
  return short;
}

function shortFailure(check) {
  return (...args) => {
    try {
      const result = check(...args);
      if (typeof result?.then !== 'function') return result;
      return result.catch((error) => {
        throw shorten(error);
      });
    } catch (error) {
      throw shorten(error);
    }
  };
}

/** The node:assert checks these tests use, with shorter failure reports. */
export const assert = {
  ok: shortFailure(nodeAssert.ok),
  equal: shortFailure(nodeAssert.equal),
  throws: shortFailure(nodeAssert.throws),
  doesNotThrow: shortFailure(nodeAssert.doesNotThrow),
  rejects: shortFailure(nodeAssert.rejects),
};

/** A manual clock: time only moves when a test calls advance(). */
export function createClock(start = 1000) {
  let current = start;
  return {
    now: () => current,
    advance(ms) {
      current += ms;
    },
  };
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets every promise callback that is already queued run. */
export function flush() {
  return new Promise((resolve) => setImmediate(resolve));
}

/** An onEvict callback that records "key=value:reason" strings. */
export function recorder() {
  const events = [];
  return {
    events,
    onEvict: (key, value, reason) => events.push(`${key}=${value}:${reason}`),
  };
}

/** A cache wired to a manual clock and an event recorder. */
export function makeCache(options = {}) {
  const clock = createClock();
  const { events, onEvict } = recorder();
  const cache = new LRUCache({ capacity: 3, now: clock.now, onEvict, ...options });
  return { cache, clock, events };
}

/** Sets the space-separated keys to 1, 2, 3, ... in order. */
export function fill(cache, keys) {
  keys.split(' ').forEach((key, index) => cache.set(key, index + 1));
}

export function expectKeys(cache, expected, label = 'keys') {
  const actual = cache.keys().join(' ');
  assert.ok(actual === expected, `${label}: got "${actual}", want "${expected}" (newest first)`);
}

export function expectEvents(events, expected, label = 'events') {
  const actual = events.join(' ');
  assert.ok(actual === expected, `${label}: got "${actual}", want "${expected}"`);
}

/** Like expectEvents, but the order of the events does not matter. */
export function expectEventSet(events, expected, label = 'events') {
  const sorted = (list) => [...list].sort().join(' ');
  const actual = sorted(events);
  const want = sorted(expected.split(' '));
  assert.ok(actual === want, `${label} (any order): got "${actual}", want "${want}"`);
}

/** Compares the four counters of stats() and names them in the failure message. */
export function expectStats(actual, expected, label = 'stats') {
  const show = (stats) => ['hits', 'misses', 'evictions', 'expirations']
    .map((name) => `${name}=${stats[name]}`)
    .join(' ');
  const [got, want] = [show(actual), show(expected)];
  assert.ok(got === want, `${label}: got ${got}, want ${want}`);
}

/** Small seeded PRNG (mulberry32): the same seed always replays the same operations. */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Slow but obviously correct model of the cache: an array ordered from the most to the least
 * recently used entry, scanned linearly. It follows the contract in the README.
 */
export class ReferenceCache {
  constructor({ capacity, ttlMs = 0, now, onEvict }) {
    this.capacity = capacity;
    this.ttlMs = ttlMs;
    this.now = now;
    this.onEvict = onEvict;
    this.entries = [];
    this.counters = { hits: 0, misses: 0, evictions: 0, expirations: 0 };
  }

  leave(index, reason) {
    const [entry] = this.entries.splice(index, 1);
    if (reason === 'capacity') this.counters.evictions++;
    if (reason === 'expired') this.counters.expirations++;
    this.onEvict(entry.key, entry.value, reason);
  }

  sweep() {
    const now = this.now();
    for (let i = this.entries.length - 1; i >= 0; i--) {
      if (this.entries[i].expiresAt <= now) this.leave(i, 'expired');
    }
    return now;
  }

  find(key) {
    return this.entries.findIndex((entry) => entry.key === key);
  }

  get(key) {
    this.sweep();
    const index = this.find(key);
    if (index < 0) {
      this.counters.misses++;
      return undefined;
    }
    this.counters.hits++;
    this.entries.unshift(...this.entries.splice(index, 1));
    return this.entries[0].value;
  }

  peek(key) {
    this.sweep();
    const index = this.find(key);
    return index < 0 ? undefined : this.entries[index].value;
  }

  has(key) {
    this.sweep();
    return this.find(key) >= 0;
  }

  set(key, value) {
    const now = this.sweep();
    const index = this.find(key);
    if (index >= 0) this.entries.splice(index, 1);
    else if (this.entries.length >= this.capacity) this.leave(this.entries.length - 1, 'capacity');
    this.entries.unshift({ key, value, expiresAt: this.ttlMs > 0 ? now + this.ttlMs : Infinity });
    return this;
  }

  delete(key) {
    this.sweep();
    const index = this.find(key);
    if (index < 0) return false;
    this.leave(index, 'deleted');
    return true;
  }

  clear() {
    this.sweep();
    while (this.entries.length > 0) this.leave(this.entries.length - 1, 'cleared');
  }

  resize(capacity) {
    this.sweep();
    this.capacity = capacity;
    while (this.entries.length > capacity) this.leave(this.entries.length - 1, 'capacity');
  }

  get size() {
    this.sweep();
    return this.entries.length;
  }

  keys() {
    this.sweep();
    return this.entries.map((entry) => entry.key);
  }

  stats() {
    this.sweep();
    return { ...this.counters };
  }
}

const KEY_POOL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function describeOutcome(target, log, op, args, { withEvents, withStats }) {
  log.events.length = 0;
  const result = target[op](...args);
  const parts = [
    `result=${result === target ? 'this' : String(result)}`,
    `keys=[${target.keys().join(' ')}]`,
    `size=${target.size}`,
  ];
  if (withEvents) parts.push(`events=[${[...log.events].sort().join(' ')}]`);
  if (withStats) parts.push(`stats=${JSON.stringify(target.stats())}`);
  return parts.join(' ');
}

/**
 * Replays seeded random operations on LRUCache and on ReferenceCache in lockstep, sharing one
 * manual clock, and fails at the first difference with a short message that names the step.
 * `ops` maps operation names to weights, for example { get: 3, set: 4, delete: 1 }.
 * Events are compared unless withEvents is false (there is no onEvict in phase 1); stats only
 * when withStats is true.
 */
export function replayAgainstModel({
  seed,
  steps,
  capacity,
  ttlMs = 0,
  ops,
  withEvents = true,
  withStats = false,
}) {
  const rand = mulberry32(seed);
  const clock = createClock();
  const realLog = recorder();
  const modelLog = recorder();
  const settings = { capacity, ttlMs, now: clock.now };
  const real = new LRUCache({ ...settings, onEvict: realLog.onEvict });
  const model = new ReferenceCache({ ...settings, onEvict: modelLog.onEvict });
  const names = Object.keys(ops);
  const totalWeight = names.reduce((sum, name) => sum + ops[name], 0);
  const compare = { withEvents, withStats };

  for (let step = 1; step <= steps; step++) {
    if (ttlMs > 0 && rand() < 0.5) clock.advance(Math.floor(rand() * ttlMs * 0.6));
    let roll = rand() * totalWeight;
    const op = names.find((name) => (roll -= ops[name]) < 0) ?? names[names.length - 1];
    const key = KEY_POOL[Math.floor(rand() * KEY_POOL.length)];
    let args = [key];
    if (op === 'set') args = [key, step];
    if (op === 'resize') args = [1 + Math.floor(rand() * 6)];
    if (op === 'clear') args = [];

    const got = describeOutcome(real, realLog, op, args, compare);
    const want = describeOutcome(model, modelLog, op, args, compare);
    assert.ok(
      got === want,
      `seed=${seed} step=${step} ${op}(${args.join(', ')})\n  cache: ${got}\n  model: ${want}`,
    );
  }
}
