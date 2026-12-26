import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { LRUCache } from '../src/index.js';
import {
  assert,
  createClock,
  deferred,
  expectEvents,
  expectKeys,
  expectStats,
  fill,
  flush,
  makeCache,
  mulberry32,
} from './helpers.js';

const ASYNC = { timeout: 3000 };
const TIME_BUDGET_MS = 3000;

/** A loader that records the keys it was asked for in `loader.calls`. */
function loaderOf(handler) {
  const loader = (key) => {
    loader.calls.push(key);
    return handler(key);
  };
  loader.calls = [];
  return loader;
}

/** Runs step(0 .. total - 1), giving up once the budget is used. Returns the steps completed. */
function runWithin(budgetMs, total, step) {
  const started = performance.now();
  for (let i = 0; i < total; i++) {
    step(i);
    if (i % 100 === 99 && performance.now() - started > budgetMs) return i + 1;
  }
  return total;
}

function assertInTime(done, total) {
  const message = `only ${done} of ${total} operations finished within ${TIME_BUDGET_MS} ms`;
  assert.ok(done === total, message);
}

/** A deterministic mix of reads and writes over `keyCount` keys. */
function makeWorkload({ seed, total, keyCount, readShare }) {
  const rand = mulberry32(seed);
  const reads = new Uint8Array(total);
  const keyIds = new Uint32Array(total);
  for (let i = 0; i < total; i++) {
    reads[i] = rand() < readShare ? 1 : 0;
    keyIds[i] = Math.floor(rand() * keyCount);
  }
  const names = Array.from({ length: keyCount }, (_, id) => `key-${id}`);
  return { reads, keyIds, names };
}

test('getOrLoad serves cached values, even falsy ones, without loading', ASYNC, async () => {
  const { cache } = makeCache({ capacity: 10 });
  const loader = loaderOf(() => 'loaded');
  const falsy = [0, '', false, null, undefined];
  falsy.forEach((value, index) => cache.set(`k${index}`, value));
  for (const [index, value] of falsy.entries()) {
    const got = await cache.getOrLoad(`k${index}`, loader);
    assert.ok(Object.is(got, value), `k${index}: got ${String(got)}, want ${String(value)}`);
  }
  assert.ok(loader.calls.length === 0, `the loader was called for: ${loader.calls.join(' ')}`);
});

test('concurrent getOrLoad calls for one key share a single load', ASYNC, async () => {
  const { cache } = makeCache();
  const gates = { a: deferred(), b: deferred() };
  const loader = loaderOf((key) => gates[key].promise);
  const results = [
    cache.getOrLoad('a', loader),
    cache.getOrLoad('b', loader),
    cache.getOrLoad('a', loader),
    cache.getOrLoad('a', loader),
  ];
  await flush();
  assert.equal(loader.calls.join(' '), 'a b', 'one load per key');
  gates.b.resolve('B');
  gates.a.resolve('A');
  assert.equal((await Promise.all(results)).join(' '), 'A B A A');
  assert.equal(await cache.getOrLoad('a', loader), 'A');
  assert.equal(loader.calls.length, 2, 'the loaded value is cached afterwards');
});

test('a loaded value is cached as the most recently used entry and can evict', ASYNC, async () => {
  const { cache, events } = makeCache({ capacity: 2 });
  fill(cache, 'a b');
  const loader = loaderOf((key) => `loaded-${key}`);
  assert.equal(await cache.getOrLoad('c', loader), 'loaded-c');
  expectKeys(cache, 'c b');
  expectEvents(events, 'a=1:capacity');
  assert.equal(await cache.getOrLoad('b', loader), 2, 'a cached value is returned as it is');
  expectKeys(cache, 'b c');
  assert.equal(loader.calls.join(' '), 'c');
});

test('a failed load rejects every waiter, is not cached, and is retried', ASYNC, async () => {
  const { cache } = makeCache();
  const failure = new Error('backend down');
  const gate = deferred();
  const loader = loaderOf(() => gate.promise);
  const first = cache.getOrLoad('a', loader);
  const second = cache.getOrLoad('a', loader);
  gate.reject(failure);
  const [r0, r1] = await Promise.allSettled([first, second]);
  assert.ok(r0.status === 'rejected' && r1.status === 'rejected', 'both waiters must be rejected');
  assert.ok(r0.reason === failure && r1.reason === failure, 'both waiters get the loader error');
  assert.equal(loader.calls.length, 1, 'the waiters shared one load');
  assert.equal(cache.has('a'), false, 'a failure must not be cached');
  assert.equal(await cache.getOrLoad('a', loaderOf(() => 'recovered')), 'recovered');
  assert.equal(cache.get('a'), 'recovered');
});

test('a synchronously throwing loader rejects the promise and blocks nothing', ASYNC, async () => {
  const { cache } = makeCache();
  const broken = loaderOf(() => {
    throw new Error('boom');
  });
  let promise;
  assert.doesNotThrow(() => {
    promise = cache.getOrLoad('a', broken);
  }, 'getOrLoad must return a rejected promise instead of throwing');
  await assert.rejects(promise, /boom/);
  assert.equal(await cache.getOrLoad('a', loaderOf(() => 'fine')), 'fine');
  assert.equal(broken.calls.length, 1);
});

test('a set during a load wins: the caller still gets the loaded value', ASYNC, async () => {
  const { cache } = makeCache();
  const gate = deferred();
  const pending = cache.getOrLoad('a', loaderOf(() => gate.promise));
  await flush();
  cache.set('a', 'fresh');
  gate.resolve('stale');
  assert.equal(await pending, 'stale');
  await flush();
  assert.equal(cache.get('a'), 'fresh', 'a late load result must not overwrite a newer write');
});

test('delete and clear during a load discard its late result', ASYNC, async () => {
  for (const invalidate of ['delete', 'clear']) {
    const { cache } = makeCache();
    const gate = deferred();
    const stale = cache.getOrLoad('a', loaderOf(() => gate.promise));
    await flush();
    cache[invalidate]('a');
    const reload = loaderOf(() => 'newer');
    const fresh = cache.getOrLoad('a', reload);
    await flush();
    assert.ok(reload.calls.length === 1, `after ${invalidate}, a new call must start a new load`);
    gate.resolve('stale');
    assert.equal(await stale, 'stale', `${invalidate}: the original caller still gets its result`);
    assert.equal(await fresh, 'newer', `${invalidate}: the new caller gets the new load`);
    await flush();
    assert.equal(cache.get('a'), 'newer', `${invalidate}: the late result must not be stored`);
  }
});

test('an expired value is loaded again and the new value gets a fresh ttl', ASYNC, async () => {
  const { cache, clock } = makeCache({ ttlMs: 100 });
  let version = 0;
  const loader = loaderOf(() => `v${++version}`);
  assert.equal(await cache.getOrLoad('a', loader), 'v1');
  clock.advance(99);
  assert.equal(await cache.getOrLoad('a', loader), 'v1', 'one millisecond before the ttl is up');
  clock.advance(1);
  assert.equal(await cache.getOrLoad('a', loader), 'v2', 'expired, so loaded again');
  clock.advance(99);
  assert.equal(await cache.getOrLoad('a', loader), 'v2', 'the reload restarted the ttl');
  assert.equal(loader.calls.length, 2);
});

test('getOrLoad counts like get: a hit if cached, else one miss per call', ASYNC, async () => {
  const { cache } = makeCache();
  const gate = deferred();
  const loader = loaderOf(() => gate.promise);
  const calls = [cache.getOrLoad('a', loader), cache.getOrLoad('a', loader)];
  gate.resolve(1);
  await Promise.all(calls);
  await cache.getOrLoad('a', loader);
  expectStats(cache.stats(), { hits: 1, misses: 2, evictions: 0, expirations: 0 });
});

test('200,000 operations on a cache of 50,000 entries finish within the time budget', () => {
  const capacity = 50_000;
  const total = 200_000;
  const { reads, keyIds, names } = makeWorkload({
    seed: 2024,
    total,
    keyCount: 100_000,
    readShare: 0.45,
  });
  const cache = new LRUCache({ capacity });

  const done = runWithin(TIME_BUDGET_MS, total, (i) => {
    if (reads[i]) cache.get(names[keyIds[i]]);
    else cache.set(names[keyIds[i]], i);
  });
  assertInTime(done, total);

  // Independent model: a Map iterates in insertion order, so delete + set marks a key as newest
  const model = new Map();
  for (let i = 0; i < total; i++) {
    const name = names[keyIds[i]];
    if (reads[i]) {
      if (model.has(name)) {
        const value = model.get(name);
        model.delete(name);
        model.set(name, value);
      }
    } else {
      model.delete(name);
      if (model.size >= capacity) model.delete(model.keys().next().value);
      model.set(name, i);
    }
  }
  const want = [...model.keys()].reverse();
  const got = cache.keys();
  assert.ok(got.length === want.length, `${got.length} keys cached, the model has ${want.length}`);
  const at = got.findIndex((key, index) => key !== want[index]);
  assert.ok(at < 0, `key order differs from the model at position ${at}: ${got[at]}`);
});

test('200,000 operations on a nearly full cache with a ttl finish within the time budget', () => {
  const capacity = 15_000;
  const ttlMs = 30_000;
  const total = 200_000;
  const { reads, keyIds, names } = makeWorkload({
    seed: 77,
    total,
    keyCount: 50_000,
    readShare: 0.3,
  });
  const clock = createClock(0);
  const cache = new LRUCache({ capacity, ttlMs, now: clock.now });
  const lastWrite = new Float64Array(names.length).fill(-Infinity);

  const done = runWithin(TIME_BUDGET_MS, total, (i) => {
    clock.advance(1);
    const id = keyIds[i];
    if (reads[i]) {
      cache.get(names[id]);
    } else {
      cache.set(names[id], i);
      lastWrite[id] = clock.now();
    }
  });
  assertInTime(done, total);

  const now = clock.now();
  const keys = cache.keys();
  assert.ok(keys.length <= capacity, `${keys.length} keys are cached, the capacity is ${capacity}`);
  const stale = keys.find((key) => now - lastWrite[Number(key.slice(4))] >= ttlMs);
  assert.ok(stale === undefined, `${stale} is still cached although its ttl has elapsed`);
  const cached = new Set(keys);
  const lost = names.filter((name, id) => now - lastWrite[id] < 500 && !cached.has(name));
  assert.ok(lost.length === 0, `${lost.length} keys written moments ago are gone, e.g. ${lost[0]}`);
  const { evictions, expirations } = cache.stats();
  assert.ok(
    evictions >= 1000 && expirations >= 1000,
    `evictions=${evictions} expirations=${expirations}, both should be in the thousands`,
  );
});
