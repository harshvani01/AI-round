import test from 'node:test';
import { LRUCache } from '../src/index.js';
import {
  assert,
  createClock,
  expectEvents,
  expectEventSet,
  expectKeys,
  expectStats,
  fill,
  makeCache,
  replayAgainstModel,
} from './helpers.js';

test('entries never expire when ttlMs is not set', () => {
  for (const options of [{}, { ttlMs: 0 }]) {
    const { cache, clock } = makeCache(options);
    cache.set('a', 1);
    clock.advance(1e9);
    assert.equal(cache.get('a'), 1);
    assert.equal(cache.size, 1);
  }
});

test('an entry expires exactly when its ttl has elapsed', () => {
  const { cache, clock } = makeCache({ ttlMs: 100 });
  cache.set('a', 1);
  clock.advance(99);
  assert.equal(cache.get('a'), 1, 'one millisecond before the ttl is up');
  clock.advance(1);
  assert.equal(cache.get('a'), undefined, 'exactly when the ttl is up');
});

test('expired entries are invisible to every accessor', () => {
  const checks = {
    get: (cache) => cache.get('a') === undefined,
    peek: (cache) => cache.peek('a') === undefined,
    has: (cache) => cache.has('a') === false,
    size: (cache) => cache.size === 1,
    keys: (cache) => cache.keys().join(' ') === 'b',
  };
  for (const [name, isCorrect] of Object.entries(checks)) {
    const { cache, clock } = makeCache({ ttlMs: 100 });
    cache.set('a', 1);
    clock.advance(60);
    cache.set('b', 2);
    clock.advance(50); // a is 110 ms old, b is 50 ms old
    assert.ok(isCorrect(cache), `${name} still reflects the expired entry`);
  }
});

test('set restarts the ttl while reading does not extend it', () => {
  const { cache, clock } = makeCache({ ttlMs: 100 });
  cache.set('a', 1);
  cache.set('b', 1);
  clock.advance(60);
  cache.get('a');
  cache.set('b', 2);
  clock.advance(60); // a is 120 ms old, b is 60 ms old
  assert.equal(cache.has('a'), false, 'a was only read, so it expires on schedule');
  assert.equal(cache.get('b'), 2, 'b was rewritten 60 ms ago');
  clock.advance(40);
  assert.equal(cache.has('b'), false, 'b is now 100 ms old');
});

test('expired entries free capacity before a live entry is evicted', () => {
  const { cache, clock, events } = makeCache({ capacity: 2, ttlMs: 100 });
  cache.set('a', 1);
  clock.advance(50);
  cache.set('b', 2);
  clock.advance(10);
  cache.get('a');
  clock.advance(50); // a is 110 ms old, b is 60 ms old
  cache.set('c', 3);
  expectKeys(cache, 'c b');
  expectEvents(events, 'a=1:expired');
});

test('every expired entry is reported once and only once', () => {
  const { cache, clock, events } = makeCache({ capacity: 5, ttlMs: 100 });
  fill(cache, 'a b c');
  clock.advance(100);
  assert.equal(cache.size, 0);
  cache.keys();
  cache.has('a');
  cache.peek('b');
  cache.get('c');
  assert.equal(cache.delete('a'), false, 'an expired entry cannot be deleted');
  cache.clear();
  expectEventSet(events, 'a=1:expired b=2:expired c=3:expired');
});

test('peek reads a value without touching recency or statistics', () => {
  const { cache } = makeCache();
  fill(cache, 'a b c');
  assert.equal(cache.peek('a'), 1);
  assert.equal(cache.peek('zzz'), undefined);
  expectKeys(cache, 'c b a');
  cache.set('d', 4);
  assert.equal(cache.has('a'), false, 'a is still the least recently used entry');
  expectStats(cache.stats(), { hits: 0, misses: 0, evictions: 1, expirations: 0 });
});

test('resize evicts the least recently used entries when shrinking', () => {
  const { cache, events } = makeCache({ capacity: 4 });
  fill(cache, 'a b c d');
  cache.get('b');
  cache.resize(2);
  assert.equal(cache.capacity, 2);
  expectKeys(cache, 'b d');
  expectEvents(events, 'a=1:capacity c=3:capacity');
});

test('resize grows the cache without evicting anything', () => {
  const { cache, events } = makeCache({ capacity: 2 });
  fill(cache, 'a b');
  cache.resize(4);
  assert.equal(cache.capacity, 4);
  fill(cache, 'c d');
  expectKeys(cache, 'd c b a');
  assert.equal(events.length, 0, 'growing must not evict');
  cache.set('e', 5);
  expectKeys(cache, 'e d c b');
  expectEvents(events, 'a=1:capacity');
});

test('resize rejects invalid capacities and changes nothing', () => {
  const { cache, events } = makeCache({ capacity: 3 });
  fill(cache, 'a b c');
  for (const capacity of [0, -1, 2.5, NaN, '2', undefined]) {
    assert.throws(
      () => cache.resize(capacity),
      RangeError,
      `resize(${String(capacity)}) should throw a RangeError`,
    );
  }
  assert.equal(cache.capacity, 3);
  expectKeys(cache, 'c b a');
  assert.equal(events.length, 0);
});

test('stats counts hits, misses, evictions and expirations', () => {
  const { cache, clock } = makeCache({ capacity: 2, ttlMs: 100 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.get('a');
  cache.get('zzz');
  cache.set('c', 3);
  cache.get('b');
  clock.advance(100);
  cache.get('a');
  expectStats(cache.stats(), { hits: 1, misses: 3, evictions: 1, expirations: 2 });
});

test('stats ignores peek, has, delete and clear and returns a snapshot', () => {
  const { cache } = makeCache();
  fill(cache, 'a b c');
  cache.peek('a');
  cache.has('b');
  cache.delete('c');
  cache.clear();
  const stats = cache.stats();
  expectStats(stats, { hits: 0, misses: 0, evictions: 0, expirations: 0 });
  cache.get('nope');
  assert.equal(stats.misses, 0, 'a snapshot taken earlier must not change');
  assert.equal(cache.stats().misses, 1);
});

test('onEvict reports the key, value and reason of every removal', () => {
  const { cache, events } = makeCache({ capacity: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);
  cache.delete('b');
  cache.clear();
  expectEvents(events, 'a=1:capacity b=2:deleted c=3:cleared');
  events.length = 0;
  fill(cache, 'x y');
  cache.clear();
  expectEventSet(events, 'x=1:cleared y=2:cleared');
});

test('onEvict runs after the entry has already left the cache', () => {
  const clock = createClock();
  const seen = [];
  const cache = new LRUCache({
    capacity: 1,
    ttlMs: 100,
    now: clock.now,
    onEvict: (key) => seen.push(`${key}:${cache.has(key)}`),
  });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.delete('b');
  cache.set('c', 3);
  clock.advance(100);
  assert.equal(cache.size, 0);
  cache.set('d', 4);
  cache.clear();
  assert.equal(seen.join(' '), 'a:false b:false c:false d:false');
});

test('overwriting a value does not call onEvict', () => {
  const { cache, events } = makeCache({ capacity: 2 });
  cache.set('a', 1);
  cache.set('a', 2);
  cache.set('a', 3);
  assert.equal(events.length, 0);
  assert.equal(cache.get('a'), 3);
});

test('random operations with expiry, resize and peek agree with a reference model', () => {
  const ops = { get: 5, set: 6, peek: 2, has: 2, delete: 1, resize: 1, clear: 0.2 };
  for (const seed of [11, 12, 13, 14, 15, 16]) {
    replayAgainstModel({ seed, steps: 400, capacity: 4, ttlMs: 120, ops, withStats: true });
  }
});
