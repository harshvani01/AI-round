import test from 'node:test';
import { LRUCache } from '../src/index.js';
import { assert, expectKeys, fill, replayAgainstModel } from './helpers.js';

test('rejects a capacity that is not a positive integer', () => {
  for (const capacity of [0, -3, 1.5, NaN, Infinity, '3', undefined]) {
    assert.throws(
      () => new LRUCache({ capacity }),
      RangeError,
      `capacity ${String(capacity)} should be rejected with a RangeError`,
    );
  }
});

test('returns undefined for unknown keys and set returns the cache', () => {
  const cache = new LRUCache({ capacity: 2 });
  assert.equal(cache.get('missing'), undefined);
  assert.ok(cache.set('a', 1) === cache, 'set should return the cache for chaining');
  assert.equal(cache.get('a'), 1);
});

test('replaces the value of an existing key without growing', () => {
  const cache = new LRUCache({ capacity: 3 });
  cache.set('a', 1);
  cache.set('a', 2);
  assert.equal(cache.get('a'), 2);
  assert.equal(cache.size, 1);
});

test('stores falsy values and tells keys of different types apart', () => {
  const cache = new LRUCache({ capacity: 10 });
  cache.set('zero', 0);
  cache.set('empty', '');
  cache.set('nothing', null);
  cache.set('unset', undefined);
  assert.equal(cache.get('zero'), 0);
  assert.equal(cache.get('empty'), '');
  assert.equal(cache.get('nothing'), null);
  assert.ok(cache.has('unset'), 'a key whose value is undefined is still cached');

  cache.set(1, 'number');
  cache.set('1', 'string');
  assert.equal(cache.get(1), 'number');
  assert.equal(cache.get('1'), 'string');
  assert.equal(cache.size, 6);
});

test('compares keys the way a Map does', () => {
  const cache = new LRUCache({ capacity: 10 });
  const objectKey = { id: 1 };
  cache.set(objectKey, 'object');
  cache.set(NaN, 'not a number');
  assert.equal(cache.get(objectKey), 'object');
  assert.equal(cache.get({ id: 1 }), undefined, 'a lookalike object is a different key');
  assert.equal(cache.get(NaN), 'not a number');
});

test('size follows additions, evictions, deletions and clear', () => {
  const cache = new LRUCache({ capacity: 3 });
  assert.equal(cache.size, 0);
  fill(cache, 'a b');
  assert.equal(cache.size, 2);
  fill(cache, 'c d e');
  assert.equal(cache.size, 3);
  cache.delete('e');
  assert.equal(cache.size, 2);
  cache.clear();
  assert.equal(cache.size, 0);
});

test('keys lists entries from the most to the least recently used, as a copy', () => {
  const cache = new LRUCache({ capacity: 4 });
  fill(cache, 'a b c');
  expectKeys(cache, 'c b a');
  const snapshot = cache.keys();
  snapshot.length = 0;
  expectKeys(cache, 'c b a', 'after emptying the returned array');
});

test('has reports presence without refreshing recency', () => {
  const cache = new LRUCache({ capacity: 3 });
  fill(cache, 'a b c');
  assert.equal(cache.has('a'), true);
  assert.equal(cache.has('zzz'), false);
  expectKeys(cache, 'c b a');
  cache.set('d', 4);
  expectKeys(cache, 'd c b');
});

test('exposes capacity as a read-only property', () => {
  const cache = new LRUCache({ capacity: 3 });
  assert.equal(cache.capacity, 3);
  assert.throws(() => {
    cache.capacity = 10;
  }, TypeError);
  assert.equal(cache.capacity, 3);
});

test('get makes an entry the most recently used', () => {
  const cache = new LRUCache({ capacity: 4 });
  fill(cache, 'a b c d');
  assert.equal(cache.get('b'), 2);
  expectKeys(cache, 'b d c a');
  cache.set('e', 5);
  expectKeys(cache, 'e b d c');
});

test('get of the oldest entry makes it the newest', () => {
  const cache = new LRUCache({ capacity: 3 });
  fill(cache, 'a b c');
  assert.equal(cache.get('a'), 1);
  expectKeys(cache, 'a c b');
  assert.equal(cache.size, 3);
});

test('an entry that was just read survives the next evictions', () => {
  const cache = new LRUCache({ capacity: 3 });
  fill(cache, 'a b c');
  cache.get('a');
  cache.set('d', 4);
  expectKeys(cache, 'd a c', 'after adding d');
  cache.set('e', 5);
  expectKeys(cache, 'e d a', 'after adding e');
});

test('adding a new key to a full cache evicts the least recently used one', () => {
  const cache = new LRUCache({ capacity: 3 });
  fill(cache, 'a b c');
  cache.get('b');
  cache.set('d', 4);
  assert.equal(cache.has('a'), false, 'a was the least recently used entry');
  assert.equal(cache.size, 3);
  expectKeys(cache, 'd b c');
});

test('keeps only the newest entries over a long run of insertions', () => {
  const cache = new LRUCache({ capacity: 3 });
  for (const key of 'abcdefg') cache.set(key, key);
  expectKeys(cache, 'g f e');
  assert.equal(cache.size, 3);
});

test('a cache of capacity one keeps only the latest entry', () => {
  const cache = new LRUCache({ capacity: 1 });
  cache.set('a', 1);
  cache.set('b', 2);
  expectKeys(cache, 'b');
  cache.set('b', 3);
  expectKeys(cache, 'b');
  assert.equal(cache.get('b'), 3);
  assert.equal(cache.has('a'), false);
});

test('overwriting a key in a full cache evicts nothing', () => {
  const cache = new LRUCache({ capacity: 3 });
  fill(cache, 'a b c');
  cache.set('b', 20);
  assert.equal(cache.has('a'), true, 'a must still be cached');
  assert.equal(cache.size, 3);
  assert.equal(cache.get('b'), 20);
});

test('overwriting a key makes it the most recently used', () => {
  const cache = new LRUCache({ capacity: 5 });
  fill(cache, 'a b c');
  cache.set('a', 10);
  expectKeys(cache, 'a c b');
});

test('overwriting the oldest entry protects it from the next eviction', () => {
  const cache = new LRUCache({ capacity: 3 });
  fill(cache, 'a b c');
  cache.set('a', 10);
  expectKeys(cache, 'a c b', 'after overwriting a');
  cache.set('d', 4);
  expectKeys(cache, 'd a c', 'after adding d');
});

test('delete removes an entry and reports whether it existed', () => {
  const cache = new LRUCache({ capacity: 3 });
  fill(cache, 'a b c');
  assert.equal(cache.delete('b'), true);
  assert.equal(cache.delete('b'), false);
  assert.equal(cache.delete('nope'), false);
  assert.equal(cache.has('b'), false);
  expectKeys(cache, 'c a');
  assert.equal(cache.size, 2);
});

test('deleting the oldest entry does not disturb later evictions', () => {
  const cache = new LRUCache({ capacity: 3 });
  fill(cache, 'a b c');
  cache.delete('a');
  fill(cache, 'd e');
  expectKeys(cache, 'e d c');
  cache.set('f', 6);
  expectKeys(cache, 'f e d');
});

test('a cache emptied by delete accepts new entries', () => {
  const cache = new LRUCache({ capacity: 2 });
  cache.set('a', 1);
  cache.delete('a');
  expectKeys(cache, '');
  fill(cache, 'b c d');
  expectKeys(cache, 'd c');
});

test('clear empties the cache, which stays usable', () => {
  const cache = new LRUCache({ capacity: 2 });
  fill(cache, 'a b');
  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(cache.get('a'), undefined);
  expectKeys(cache, '');
  fill(cache, 'x y z');
  expectKeys(cache, 'z y');
});

test('random operations agree with a reference model', () => {
  const ops = { get: 6, set: 8, has: 2, delete: 2, clear: 0.3 };
  for (const [seed, capacity] of [[1, 4], [2, 1], [3, 2], [4, 6], [5, 3]]) {
    replayAgainstModel({ seed, steps: 300, capacity, ops, withEvents: false });
  }
});
