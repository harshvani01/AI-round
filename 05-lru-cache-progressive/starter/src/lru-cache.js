import { DoublyLinkedList, ListNode } from './linked-list.js';

function assertCapacity(capacity) {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError(`capacity must be a positive integer, got ${String(capacity)}`);
  }
}

/**
 * Least-recently-used cache.
 *
 * Entries live in a doubly linked list ordered by recency (head = most recently used) and a Map
 * gives O(1) access to the list node of every key.
 */
export class LRUCache {
  #capacity;
  #index = new Map();
  #list = new DoublyLinkedList();

  /**
   * @param {object} options
   * @param {number} options.capacity Maximum number of entries (positive integer).
   */
  constructor({ capacity } = {}) {
    assertCapacity(capacity);
    this.#capacity = capacity;
  }

  /** Maximum number of entries. */
  get capacity() {
    return this.#capacity;
  }

  /** Number of entries currently cached. */
  get size() {
    return this.#index.size;
  }

  /** Returns the value for `key` and marks it as most recently used. */
  get(key) {
    const node = this.#index.get(key);
    if (!node) return undefined;
    this.#list.moveToFront(node);
    return node.value;
  }

  /** True if `key` is cached. Does not change recency. */
  has(key) {
    return this.#index.has(key);
  }

  /**
   * Stores `value` under `key` as the most recently used entry.
   * A new key in a full cache evicts the least recently used entry.
   */
  set(key, value) {
    if (this.#index.size >= this.#capacity) this.#evictLeastRecentlyUsed();
    const existing = this.#index.get(key);
    if (existing) {
      existing.value = value;
      return this;
    }
    this.#index.set(key, this.#list.pushFront(new ListNode(key, value)));
    return this;
  }

  /** Removes `key`. Returns true if it was cached. */
  delete(key) {
    const node = this.#index.get(key);
    if (!node) return false;
    this.#list.remove(node);
    this.#index.delete(key);
    return true;
  }

  /** Removes every entry. */
  clear() {
    this.#index.clear();
    this.#list = new DoublyLinkedList();
  }

  /** Keys from the most to the least recently used, as a new array. */
  keys() {
    return Array.from(this.#list, (node) => node.key);
  }

  /** Returns the value for `key` without changing recency or statistics. */
  peek(key) {
    throw new Error('peek() is not implemented');
  }

  /** Changes the capacity, evicting least recently used entries if the cache is now too big. */
  resize(capacity) {
    throw new Error('resize() is not implemented');
  }

  /** Snapshot of the counters since the cache was created. */
  stats() {
    throw new Error('stats() is not implemented');
  }

  /** Returns the cached value for `key`, or loads it with `loader(key)` and caches it. */
  getOrLoad(key, loader) {
    throw new Error('getOrLoad() is not implemented');
  }

  #evictLeastRecentlyUsed() {
    const oldest = this.#list.tail;
    this.#list.remove(oldest);
    this.#index.delete(oldest.key);
  }
}
