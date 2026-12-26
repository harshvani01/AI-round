# 05 · LRU Cache, Grown in Three Parts ("@acme/cache")

> **Modeled on:** LinkedIn's "Coding with AI" onsite round (CoderPad with a built-in assistant; one problem grown in
> incremental parts, where the optimal solution weighs more than the first working one) ·
> **Language:** Node 22+ (zero dependencies) · **Difficulty:** Medium–Hard · **Time box:** 60 min ·
> **Skills:** linked list + hash map invariants, debugging from failing tests, TTL expiry with an injected clock,
> eviction callbacks and stats, async single-flight (request coalescing), promise error handling, complexity

## Scenario

`@acme/cache` is a tiny in-process cache that platform services put in front of slow lookups (user profiles, feature
flags). Version 1 is an LRU cache built from a hand-written doubly linked list and a `Map`, and teams report entries
that vanish when they should not. Three requests are queued behind that: entries must expire, the cache needs callbacks
and counters, and concurrent lookups of one key must share a single load. Fix what is wrong, then grow the package in
the order the product team asks, keeping every earlier part green. An AI assistant is built into your editor.

## The repo you are given

```
starter/
├── package.json                  # ES modules, no dependencies; npm scripts per phase
├── src/
│   ├── index.js                  # public entry point (re-exports LRUCache)
│   ├── linked-list.js            # DATA MODEL: ListNode, DoublyLinkedList (head/tail pointers, no sentinels)
│   └── lru-cache.js              # LOGIC: LRUCache = Map index + recency list; stubs for the Phase 2-3 methods
└── test/
    ├── helpers.js                # fake clock, deferred(), slow reference model, seeded random replay
    ├── watchdog.js               # aborts a run that makes no progress (see below)
    ├── phase1-core.test.js       # Phase 1: get / set / delete / eviction order        (23 tests)
    ├── phase2-features.test.js   # Phase 2: ttl, peek, resize, stats, onEvict          (16 tests)
    └── phase3-getorload.test.js  # Phase 3: getOrLoad single-flight + two scale guards (11 tests)
```

`src/` is about 170 lines: read all of it before you prompt anything. The tests only use the public API of
`LRUCache`, never the list internals, so you may restructure freely.

## Set up and run the tests

From the `starter/` folder (nothing to install, Node 22 or newer):

```powershell
node --test "test/*.test.js"
```

Variations: `npm run test:phase1` (also `:phase2`, `:phase3`) runs one phase; `node --test --test-name-pattern "expire"
"test/*.test.js"` runs the tests whose name matches; add `--test-reporter=tap` for TAP output (`# tests`, `# fail`).

**Where you start: 50 tests, 29 failing** (Phase 1: 4 of 23, Phase 2: 14 of 16, Phase 3: 11 of 11).

Two things about the harness: failure output is short on purpose (`test/helpers.js` wraps `node:assert` and trims
stack traces), and a synchronous infinite loop cannot be stopped by a test timeout, so `test/watchdog.js` kills the run
with `Aborted: no progress for 8 s ...` if the code under test stops responding. Then run single tests with
`--test-name-pattern` to find the culprit.

## Your task

In a real round the phases are revealed one at a time. Pace yourself the same way: reading ahead to plan a design is
fine, but Phases 1 and 2 must stay green when you finish Phase 3.

### Phase 1 — Make the existing cache correct (~15 min)

`test/phase1-core.test.js` should pass completely, without editing it. There is more than one root cause, they are not
all in the same file, and fixing one can change which tests fail: re-run after every fix. Fix causes, not symptoms.

The contract of the cache you inherit:

* `new LRUCache({ capacity })`: `capacity` must be a positive integer, otherwise `RangeError`. Read-only `capacity`
  and `size` getters.
* `get(key)` returns the value (or `undefined`) and makes the entry the most recently used one.
* `set(key, value)` returns the cache and stores the entry as the most recently used one. A **new** key in a full
  cache evicts the least recently used entry; replacing the value of an existing key evicts nothing.
* `has(key)` does not change recency. `delete(key)` returns `true` if the key was cached. `clear()` empties the cache.
* `keys()` returns the keys from the most to the least recently used, as a fresh array.
* Keys compare the way `Map` keys do (`NaN` works, objects by identity). `0`, `''`, `null`, `undefined` are real values.

Be ready to explain what invariant ties the `Map` to the list, and the cost of each operation.

### Phase 2 — Expiry, `peek`, `resize`, `stats`, `onEvict` (~25 min)

The constructor grows to `new LRUCache({ capacity, ttlMs = 0, now = Date.now, onEvict = null })`.

* **TTL:** an entry lives `ttlMs` milliseconds, counted from its **last `set`**; reading does **not** extend it. It is
  expired when `now() >= writtenAt + ttlMs`. `0` (or unset) means entries never expire. Time comes only from `now()`.
* **Lazy expiry, no timers:** every public method except the `capacity` getter first removes the entries that have
  expired. So `get`, `peek`, `has`, `size`, `keys()` and `stats()` never show an expired entry, an expired entry frees
  its slot before a live one is evicted, and each expired entry is reported exactly once.
* `peek(key)`: like `get`, but changes neither recency nor statistics.
* `resize(capacity)`: validates like the constructor (`RangeError`, nothing changes). Shrinking evicts the least
  recently used entries until the cache fits.
* `stats()` returns a snapshot `{ hits, misses, evictions, expirations }`. `get` counts one hit or one miss; `peek`,
  `has`, `delete` and `clear` count nothing; `evictions` counts capacity evictions, `expirations` expired entries.
* `onEvict(key, value, reason)` is called for every entry that leaves the cache; `reason` is `'capacity'`,
  `'expired'`, `'deleted'` (by `delete`) or `'cleared'` (by `clear`). It runs **after** the entry has left, so
  `cache.has(key)` is already `false` inside it. Replacing a value is not an eviction. The callback must not modify
  the cache. The order of the events of one `clear()` is unspecified.

```js
const clock = { t: 0 };
const cache = new LRUCache({ capacity: 2, ttlMs: 100, now: () => clock.t, onEvict: console.log });
cache.set('a', 1);                // written at t = 0
clock.t = 99;  cache.get('a');    // 1, and the read does not extend the ttl
clock.t = 100; cache.get('a');    // undefined, and onEvict('a', 1, 'expired') ran exactly once
cache.stats();                    // { hits: 1, misses: 1, evictions: 0, expirations: 1 }
```

Checked by `test/phase2-features.test.js`, including a randomized comparison with a slow reference model. Two of its
tests already pass today and must stay green.

### Phase 3 — `getOrLoad` and scale (~20 min)

```js
cache.getOrLoad(key, loader)   // -> Promise<value>;  loader(key) may return a value or a promise, or throw
```

* A cached value (even a falsy one) is returned without calling `loader`; that is a hit, like `get`.
* Otherwise `loader(key)` runs and its result is stored as the most recently used entry (which may evict).
  A loader that throws synchronously gives a rejected promise: `getOrLoad` itself never throws.
* **Single flight:** concurrent calls for one key share one load, so the loader runs once.
* A failed load rejects every caller waiting for it, is **not** cached, and the next call tries again.
* If the key is `set`, `delete`d or `clear`ed while its load is running, the callers still get the loaded value, but
  the cache does not store it (the newest write wins), and a later call starts a new load.
* Every call that does not find a cached value counts one miss, including callers that join a load in flight.
* An expired value is loaded again, and the new value gets a fresh TTL.

The last two tests are the "hidden large input": 200,000 operations on a cache of 50,000 entries, and 200,000
operations with a ttl on a nearly full cache, each against a 3000 ms wall-clock budget, and the final contents are
compared with an independent model. Before you optimize, say what each operation of your code costs as a function of
the cache size, and measure rather than guess. Then make the scale tests pass without breaking Phases 1–2.

## Ground rules

* The AI assistant is allowed and expected, as in the real round. You own every line you keep: be able to explain it.
* Run the tests after every small change, not only at the end. Do not edit existing tests (adding your own is welcome).
* Keep the public API. Standard library only. No wall-clock sleeps in tests, no timers for expiry.
* Where the spec is silent, ask or write your assumption down (for example: what if `onEvict` throws?).

## What the interviewer is watching

* **Problem solving:** do you state the invariants (list order = `keys()` order, `Map` = list contents) and the cost of
  each design before you code? Does the first working Phase 2 get replaced by a better one when Phase 3 asks for it?
* **Debugging method:** reproduce, hypothesize, confirm, fix the cause. Bugs can hide each other: do you re-run and
  re-think after each fix instead of stacking guesses?
* **Code quality:** one place where an entry leaves the cache, so lists, counters and `onEvict` cannot drift apart.
* **Verification:** do you check the assistant's code against the contract and your own tests? Do you spot a draft
  that passes the visible tests but breaks on a sync loader, a falsy value or a failed load?
* **Communication:** plan before prompting, narrate what you keep and reject, and state assumptions out loud.
* **AI collaboration:** small prompts with the file, the contract and the failing output, never "make all tests pass".

## Stretch questions

1. `onEvict` throws, or calls `cache.set`. What should happen, and what would you change to guarantee it?
2. What does your expiry bookkeeping cost per entry in memory? Could the `Map` alone do both jobs?
3. 1,000 concurrent `getOrLoad` calls hit one cold key and the loader takes 2 s: how many loads run, what would you add?
4. The clock can jump backwards (NTP). What breaks, and how would you defend against it?
5. Entries get a weight (bytes). What changes in `set`, `resize` and eviction?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Before changing anything, write down what must always be true about the list and the `Map`, then replay a
  failing test by hand, printing `keys()` after every step.
* Hint 2: Fix Phase 1 one cause at a time and re-run the whole phase each time; a test that passes today may be
  passing for the wrong reason.
* Hint 3: Entries are written in time order. Which entry can expire next, and where could you keep it so that finding
  it costs O(1)? For `getOrLoad`, where do you register the in-flight promise, and what must happen when it settles?

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
