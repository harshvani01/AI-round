import { DoublyLinkedList, ListNode } from './linked-list.js';

function assertCapacity(capacity) {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError(`capacity must be a positive integer, got ${String(capacity)}`);
  }
}

/** A cache entry: a node of the recency list that also knows when it expires. */
class Entry extends ListNode {
  expiresAt = Infinity;
  expiryLink = null;
}

/**
 * Least-recently-used cache with optional time-based expiry.
 *
 * Recency lives in a doubly linked list (head = most recently used). Expiry lives in a second
 * list ordered by time of writing, so the entry to evict and the next entry to expire are always
 * at a list tail. A Map gives O(1) access to the entry of every key.
 *
 * Expiry is lazy, there are no timers: every method except `capacity` first removes the entries
 * whose time has come and reports them through `onEvict` with the reason "expired".
 */
export class LRUCache {
  #capacity;
  #ttlMs;
  #now;
  #onEvict;
  #index = new Map();
  #recency = new DoublyLinkedList();
  #expiry = new DoublyLinkedList();
  #inFlight = new Map();
  #hits = 0;
  #misses = 0;
  #evictions = 0;
  #expirations = 0;

  /**
   * @param {object} options
   * @param {number} options.capacity Maximum number of entries (positive integer).
   * @param {number} [options.ttlMs=0] Time to live of an entry in milliseconds, counted from
   *   its last `set`. Reading does not extend it. 0 disables expiry.
   * @param {() => number} [options.now] Clock in milliseconds, defaults to `Date.now`.
   * @param {(key: any, value: any, reason: string) => void} [options.onEvict] Called after an
   *   entry has left the cache, with the reason "capacity", "expired", "deleted" or "cleared".
   *   Replacing the value of a key is not an eviction. The callback must not modify the cache.
   */
  constructor({ capacity, ttlMs = 0, now = Date.now, onEvict = null } = {}) {
    assertCapacity(capacity);
    this.#capacity = capacity;
    this.#ttlMs = ttlMs;
    this.#now = now;
    this.#onEvict = onEvict;
  }

  /** Maximum number of entries. Change it with `resize`. */
  get capacity() {
    return this.#capacity;
  }

  /** Number of live entries. */
  get size() {
    this.#sweep();
    return this.#index.size;
  }

  /** Returns the value for `key` and marks it as most recently used. */
  get(key) {
    return this.#touch(key)?.value;
  }

  /** Returns the value for `key` without changing recency or statistics. */
  peek(key) {
    this.#sweep();
    return this.#index.get(key)?.value;
  }

  /** True if `key` is cached. Does not change recency or statistics. */
  has(key) {
    this.#sweep();
    return this.#index.has(key);
  }

  /**
   * Stores `value` under `key` as the most recently used entry and restarts its time to live.
   * A new key in a full cache evicts the least recently used entry.
   */
  set(key, value) {
    const now = this.#sweep();
    this.#inFlight.delete(key);
    let entry = this.#index.get(key);
    if (entry) {
      entry.value = value;
      this.#recency.moveToFront(entry);
    } else {
      if (this.#index.size >= this.#capacity) this.#remove(this.#recency.tail, 'capacity');
      entry = new Entry(key, value);
      this.#recency.pushFront(entry);
      this.#index.set(key, entry);
    }
    this.#restartTtl(entry, now);
    return this;
  }

  /** Removes `key`. Returns true if it was cached. */
  delete(key) {
    this.#sweep();
    this.#inFlight.delete(key);
    const entry = this.#index.get(key);
    if (!entry) return false;
    this.#remove(entry, 'deleted');
    return true;
  }

  /** Removes every entry. */
  clear() {
    this.#sweep();
    this.#inFlight.clear();
    while (this.#recency.tail) this.#remove(this.#recency.tail, 'cleared');
  }

  /** Keys from the most to the least recently used, as a new array. */
  keys() {
    this.#sweep();
    return Array.from(this.#recency, (entry) => entry.key);
  }

  /** Changes the capacity, evicting least recently used entries if the cache is now too big. */
  resize(capacity) {
    assertCapacity(capacity);
    this.#sweep();
    this.#capacity = capacity;
    while (this.#index.size > this.#capacity) this.#remove(this.#recency.tail, 'capacity');
  }

  /** Snapshot of the counters since the cache was created. */
  stats() {
    this.#sweep();
    return {
      hits: this.#hits,
      misses: this.#misses,
      evictions: this.#evictions,
      expirations: this.#expirations,
    };
  }

  /**
   * Returns the cached value or loads it with `loader(key)`. Concurrent calls for one key share
   * a single load. A failed load is not cached and rejects every caller waiting for it. If the
   * key is set, deleted or cleared while its load is running, the callers still receive the
   * loaded value but the cache does not store it.
   *
   * @returns {Promise<any>}
   */
  getOrLoad(key, loader) {
    const entry = this.#touch(key);
    if (entry) return Promise.resolve(entry.value);
    const pending = this.#inFlight.get(key);
    if (pending) return pending.promise;
    // Registered before the loader runs, so a loader that throws synchronously is cleaned up too
    const load = { promise: null };
    this.#inFlight.set(key, load);
    load.promise = this.#load(key, loader, load);
    return load.promise;
  }

  async #load(key, loader, load) {
    try {
      const value = await loader(key);
      if (this.#inFlight.get(key) === load) this.set(key, value);
      return value;
    } finally {
      if (this.#inFlight.get(key) === load) this.#inFlight.delete(key);
    }
  }

  /** Removes expired entries, oldest first, and returns the time that was used. */
  #sweep() {
    const now = this.#now();
    let link;
    while ((link = this.#expiry.tail) && link.value.expiresAt <= now) {
      this.#remove(link.value, 'expired');
    }
    return now;
  }

  /** Counts a hit or a miss for `key` and returns its entry, moved to the front. */
  #touch(key) {
    this.#sweep();
    const entry = this.#index.get(key);
    if (!entry) {
      this.#misses++;
      return undefined;
    }
    this.#hits++;
    this.#recency.moveToFront(entry);
    return entry;
  }

  #restartTtl(entry, now) {
    if (this.#ttlMs === 0) return;
    entry.expiresAt = now + this.#ttlMs;
    if (entry.expiryLink) this.#expiry.moveToFront(entry.expiryLink);
    else entry.expiryLink = this.#expiry.pushFront(new ListNode(entry.key, entry));
  }

  /** Detaches the entry everywhere before telling `onEvict`, so the callback sees clean state. */
  #remove(entry, reason) {
    this.#index.delete(entry.key);
    this.#recency.remove(entry);
    if (entry.expiryLink) {
      this.#expiry.remove(entry.expiryLink);
      entry.expiryLink = null;
    }
    if (reason === 'capacity') this.#evictions++;
    else if (reason === 'expired') this.#expirations++;
    this.#onEvict?.(entry.key, entry.value, reason);
  }
}
