# Solution & approach — LRU Cache, Grown in Three Parts

> Spoilers. Try [README.md](README.md) first. Reference code: [./solution/](solution/)

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Read all 172 lines. Write down what must be true after every call: the map and the
   list hold the same entries, the list is in the order of use from head to tail, there are never more entries than
   allowed, and an entry is pushed out only when a *new* key needs its place. Each bug breaks one of these sentences.
   Run the 50 tests: 29 are red, but only 4 of them are bugs.
2. **Fix the bugs and compare names (5 to 15).** *Ask yourself: what if the entry I move is the last one in the list?
   And is this a new key or an old one?* Red tests: 29, 28, 28, 24. The number stands still once: one test turns green,
   and another one that was green by accident turns red. Only the names show that.
3. **Expiry without timers (15 to 40).** Let every public method first throw out what is too old. Then nobody can see an
   old entry, and you cannot forget the check in one place. *Ask yourself: which entry has to go next, and can I find it
   without searching?* All entries live equally long, so it is the one that was written first. Keep a second list in the
   order of writing. And let every way out (pushed out, too old, deleted) go through one method.
4. **`getOrLoad` (40 to 50).** First write down what can overlap: two callers for one key, a loader that fails, a `set`
   or a `delete` while the loader is still running. *Ask yourself: if my result comes late, is it still wanted?*
   Remember the running load of each key, and store its result only if it is still the one you remember.
5. **Speed (50 to 55).** With the two lists nothing is left to do. If a test is still too slow, look for a loop over
   *all* entries that runs on every call.
6. **Wrap up (55 to 60).** Say what each method costs, and why the order of writing is also the order of expiry.

## TL;DR

* **Bug 1, a stale `tail`** (`src/linked-list.js`): `moveToFront` does not update `tail` when the moved node *is* the tail,
  so the next eviction removes the entry you just read. `keys()` walks from `head` and hides it.
* **Bug 2, evict before lookup** (`set`): room is made before the key is looked up, so overwriting a key in a full cache
  evicts an innocent entry.
* **Bug 3, an overwrite is not a use** (`set`): the overwrite branch skips recency. Bug 2 masks it in one test, so fixing
  Bug 2 first turns a green test red.
* **Expiry:** lazy, no timers: one `#sweep()` first in every public method, a second linked list in write order whose tail
  is the next entry to expire, and one `#remove(entry, reason)` for every exit.
* **`getOrLoad`:** an `#inFlight` map of `{ promise }` tokens; a late result is stored only if its own token is still
  registered, so a `set`, `delete` or `clear` during the load wins.
* **Scale:** one ttl for all entries means write order is expiry order, so only the list tail can be expired. Per-call scans
  are O(n): an array draft finished 16,400 of 200,000 operations in the 3 s budget, a Map draft with a scan-all sweep 33,600.
  The reference runs the budgeted loop of either test in 67-441 ms on this machine.
* **Complexity:** `get`, `set`, `peek`, `has`, `delete`, `getOrLoad` O(1) amortized; `resize` O(evicted); `keys`, `clear` O(n).

## How the code fits together

```mermaid
flowchart LR
  T[test files] --> I[index.js]
  I --> C[LRUCache]
  C --> M[index Map from key to entry]
  C --> R[recency list head is newest]
  C --> E[expiry list tail expires next]
  C --> F[inFlight Map from key to load]
  R --> L[linked-list.js]
  E --> L
```

An entry is a node of the recency list; with a ttl it also owns a small node (`entry.expiryLink`) in the expiry list, because
one node has a single `prev`/`next` pair. The `Map` finds an entry by key; eviction and expiry only ever look at a list tail.
The starter has just the `Map` and the recency list; Phases 2 and 3 add the other two boxes.

## Step 0 — Orient before you touch anything (first 5 minutes)

Read all 172 lines in this order: `package.json` (scripts, no dependencies) → `src/linked-list.js` (the data model) →
`src/lru-cache.js` (the logic) → the test *names* (they describe behavior, never causes). Write down the invariants every bug
below breaks: (1) `#index` and the recency list hold the same entries; (2) list order is recency order, `head` newest, `tail`
the next to evict; (3) `size <= capacity` after every public call; (4) an entry is evicted only when a *new* key needs its place
or `resize` asks for it. Then run the suite and read the *shape* of the failures:

```powershell
cd starter
node --test --test-reporter=spec "test/*.test.js"
```

Real output, trimmed to the red Phase 1 tests and the summary:

```text
✖ an entry that was just read survives the next evictions (1.3084ms)
✖ overwriting a key in a full cache evicts nothing (0.7383ms)
✖ overwriting a key makes it the most recently used (0.2508ms)
✖ random operations agree with a reference model (1.0283ms)
ℹ tests 50
ℹ pass 21
ℹ fail 29
```

* The 4 red Phase 1 tests are the bugs. The other 25 reds are the backlog: 14 in the Phase 2 file and 11 in the Phase 3 file
  (nine trip over `getOrLoad() is not implemented`; two are scale tests). Two Phase 2 tests are already green and must stay
  green: `entries never expire when ttlMs is not set` and `overwriting a value does not call onEvict`.
* The two scale tests: `49999 keys cached, the model has 50000` is Bug 2 seen at scale (green once Phase 1 is right);
  `key-25794 is still cached although its ttl has elapsed` needs the Phase 2 ttl.

Say your plan aloud (README pacing: 15 / 25 / 20 minutes), then start with Phase 1.

## Phase 1 — Debugging (~15 min)

For each bug: **reproduce → one hypothesis → smallest check → one fix → re-run everything → compare the failing test *names*,
not the count.** `npm run test:phase1` runs one phase. The random test stops at its first difference but cannot say which
cause it hit, so it is the end-of-phase net.

### Bug 1 — the stale `tail`

**Symptom.** `an entry that was just read survives the next evictions` (fill `a b c`, `get('a')`, `set('d')`) fails with
`after adding d: got "d c b", want "d a c" (newest first)`: `b` should have gone, the entry just read was evicted.

**Hypothesis.** The order right after `get('a')` is right (the neighbouring `get` tests pass), so `keys()`, which walks from
`head`, is fine and eviction, which reads `tail`, is not. **Confirm** with a throwaway script next to `src/` (delete it
afterwards):

```js
import { DoublyLinkedList, ListNode } from './src/linked-list.js';

const list = new DoublyLinkedList();
for (const key of 'abc') list.pushFront(new ListNode(key, 0)); // order: c b a, tail is a
list.moveToFront(list.tail);
console.log([...list].map((n) => n.key).join(' '), '| head', list.head.key, '| tail', list.tail.key);
```

The starter prints `a c b | head a | tail a`: the order is right but `tail` is still `a`, the node that just moved to the front.
The solution prints `... | tail b`.

**Root cause and fix.** `moveToFront` relinks the neighbours but never updates `tail`; `remove()` in the same file has the
`else this.tail = node.prev` branch and `moveToFront` forgot it (`src/linked-list.js`):

```diff
@@ -46,6 +46,7 @@
     if (node === this.head) return;
     node.prev.next = node.next;
     if (node.next) node.next.prev = node.prev;
+    else this.tail = node.prev;
     node.prev = null;
     node.next = this.head;
     this.head.prev = node;
```

`npm run test:phase1` now: `ℹ pass 20`, `ℹ fail 3` (whole suite 22 pass / 28 fail).

**Why it was easy to miss.** It only shows when the moved node is the *tail* and an eviction follows. One existing `get` test
moves a middle node; the other moves the tail but asserts only `keys()` and `size`, which never read `tail`. **Lesson:**
with two pointers, check every mutation against `head` and `tail` in all four positions (only node, head, middle, tail).
It reaches beyond Phase 1: trap 5 shows what it does to the Phase 2 code.

### Bug 2 — the eviction runs before the lookup

**Symptom.** `overwriting a key in a full cache evicts nothing` (fill `a b c`, `set('b', 20)`) fails with
`a must still be cached` (`false !== true`): the overwrite evicted `a`.

**Hypothesis and confirm.** `set` evicts when `size >= capacity` before it knows whether the key is new, and an overwrite adds
nothing. The smallest check is three lines in a throwaway script: with `capacity: 2`, `set('a', 1).set('b', 2).set('b', 3)`
must leave `keys()` equal to `[ 'b', 'a' ]`; the starter prints `[ 'b' ]`.

**Root cause and fix.** Two statements in the wrong order. Look the key up first; only a *new* key can need room
(`src/lru-cache.js`):

```diff
@@ -54,12 +54,12 @@
    * A new key in a full cache evicts the least recently used entry.
    */
   set(key, value) {
-    if (this.#index.size >= this.#capacity) this.#evictLeastRecentlyUsed();
     const existing = this.#index.get(key);
     if (existing) {
       existing.value = value;
       return this;
     }
+    if (this.#index.size >= this.#capacity) this.#evictLeastRecentlyUsed();
     this.#index.set(key, this.#list.pushFront(new ListNode(key, value)));
     return this;
   }
```

**Lesson.** Decide *what kind of operation this is* (insert or overwrite) before you make room for it. The first scale test
saw the same bug at scale: each wrongful eviction loses one entry, hence `49999 keys cached, the model has 50000`.

Re-run: the whole suite stays at 22 pass / 28 fail. **The count did not move, the names did.** `npm run test:phase1` now
(stack frames dropped, the random test's detail lines cut):

```text
✖ overwriting a key makes it the most recently used (1.8351ms)
  AssertionError [ERR_ASSERTION]: keys: got "c b a", want "a c b" (newest first)
✖ overwriting the oldest entry protects it from the next eviction (0.1662ms)
  AssertionError [ERR_ASSERTION]: after overwriting a: got "c b a", want "a c b" (newest first)
✖ random operations agree with a reference model (0.8619ms)
```

`overwriting the oldest entry protects it...` was green in the starter and is red now. It passed by accident: Bug 2 evicted
`a` (the oldest entry, the very key being overwritten) and `set` then re-inserted it at the front through the new-key path.
Two wrongs, one right answer. Fixing Bug 2 removed the accident and exposed Bug 3.

### Bug 3 — an overwrite is a use

**Symptom and hypothesis.** `keys: got "c b a", want "a c b"` (above): the existing-key branch updates the value and returns
without refreshing recency. With `capacity: 3`, `set('a', 1).set('b', 2).set('a', 3)` should give `[ 'a', 'b' ]`; the starter
prints `[ 'b', 'a' ]`. **Fix** (`src/lru-cache.js`):

```diff
@@ -57,6 +57,7 @@
     const existing = this.#index.get(key);
     if (existing) {
       existing.value = value;
+      this.#list.moveToFront(existing);
       return this;
     }
     if (this.#index.size >= this.#capacity) this.#evictLeastRecentlyUsed();
```

`npm run test:phase1` now: `ℹ pass 23`, `ℹ fail 0`. The whole suite is at 26 pass / 24 fail: Phase 1's 23, the two Phase 2 tests
that were already green, and the first scale test. **Lesson:** for every mutating method ask what its "key already there"
path does to the *order* and to the *counters*. `getOrLoad` stores through `set`, so this path matters again in Phase 3.

The whole disentangling, from real runs (test names shortened):

| After fixing | Red Phase 1 tests | Whole suite |
|---|---|---|
| nothing | `just read`, `evicts nothing`, `most recently used`, `random` | 21 pass / 29 fail |
| Bug 1 | `evicts nothing`, `most recently used`, `random` | 22 / 28 |
| Bugs 1 + 2 | `most recently used`, `oldest entry protects`, `random` | 22 / 28 |
| Bugs 1 + 2 + 3 | none | 26 / 24 |

I ran all eight combinations of the three fixes: `oldest entry protects` is green in the starter and whenever Bug 2 is still
open, and red whenever Bug 2 is fixed while Bug 1 or Bug 3 is not. The order of the fixes changes what you see, not where you
end. Tests to add yourself: move the tail and then evict; overwrite in a full cache; overwrite and then evict.

## Phase 2 — Expiry, `peek`, `resize`, `stats`, `onEvict` (~25 min)

**In your words.** An entry lives `ttlMs` from its *last `set`* (a read does not extend it) and is expired once
`now() >= writtenAt + ttlMs`. Expiry is lazy: every public method but `capacity` first removes expired entries, so they are
invisible, free their slot before a live entry is evicted, and reach `onEvict` once. `peek` is a `get` that touches nothing;
`resize` validates like the constructor and evicts from the LRU end; `stats()` returns a snapshot of four counters.

**Design.** Put the clock in one place, `#sweep()`, called first in every public method, so expiry cannot be forgotten in one
accessor and the Phase 3 optimization touches only `#sweep`, `#restartTtl` and `#remove`. The real decision is the structure
for the expiry order; choose by cost per call:

| Approach | Cost per call | Verdict |
|---|---|---|
| `setTimeout` per entry | O(1) | Rejected: the contract forbids timers and gives you a clock. Tried: 10 tests red and a run of about 32 s (my reading: a fake clock does not fire real timers, and pending 30 s timers keep Node alive) |
| Scan every entry in `#sweep` | O(n) | Correct and passes all 16 Phase 2 tests; exactly what Phase 3 punishes |
| Second linked list in write order | O(1) per expired entry | **Chosen.** One ttl for everyone means write order = expiry order, so only the tail can expire |
| Second `Map` in write order | O(1) per expired entry | Valid alternative (re-insert a key on every write): a two-`Map` variant I ran passes 50 of 50 |

An entry cannot sit in two lists with one `prev`/`next` pair, so the expiry list gets a small node per entry
(`entry.expiryLink`, whose `value` points back at the entry): O(1) removal from either list. From `solution/src/lru-cache.js`
(`set` calls `#sweep()` first and `#restartTtl(entry, now)` last):

```js
  #restartTtl(entry, now) {
    if (this.#ttlMs === 0) return;
    entry.expiresAt = now + this.#ttlMs;
    if (entry.expiryLink) this.#expiry.moveToFront(entry.expiryLink);
    else entry.expiryLink = this.#expiry.pushFront(new ListNode(entry.key, entry));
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
```

* `#sweep()` returns the time it used, so `set` stamps `expiresAt` with the very reading it swept with. `peek` is `#sweep()`
  plus a lookup that never calls `#touch`; `resize` validates first, sweeps, then removes the recency tail with `'capacity'`.
* `#remove` is the **only** exit: map, both lists, counters, then `onEvict` **last**, so `has(key)` is already `false` inside
  the callback and the counters cannot drift from the events.
* **Complexity:** each entry's expiry node is pushed once, moved on every write and popped once, so everything is O(1)
  amortized; `resize` is O(entries evicted).
* **Tests I would add:** the boundary at `ttl - 1` and at `ttl` (changing `<=` to `<` in `#sweep` turned 7 existing tests red,
  so check that yours would notice), `peek` on an expired key reported exactly once, and `clear()` on a cache with a ttl.

## Phase 3 — `getOrLoad` and scale (~20 min)

### Part A — single flight

List the races before writing code: two callers for one key; a loader that rejects; a loader that throws synchronously; a
`set` during the load; a `delete` followed by a *new* `getOrLoad` while the old load is still in flight (two loads, one key).

```js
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
```

* In an `async` function `await` accepts a plain value or a promise, and a synchronous throw becomes a rejection, so a
  throwing loader cannot make `getOrLoad` throw. The cleanup is a `try/finally` *inside* it, so no derived promise is left
  unhandled (trap 4).
* The checks are identities (`=== load`), not a boolean: after `delete(key)` and a new `getOrLoad(key)` two loads exist, and
  the old one must neither store its late result nor remove the new load's registration (my reading of the code; no test
  isolates the second half). "The newest write wins" is done by *detaching the load*: `set`, `delete` and `clear` start with
  `this.#inFlight.delete(key)` (`clear` with `.clear()`), so there is no flag to forget.
* `#touch` runs before the in-flight lookup, so every call counts one hit or one miss, joiners included. Falsy values are
  hits because the check is on the *entry*, not on the value.

### Part B — scale

**Measure, do not guess.** The two budget tests run 200,000 operations each. I wrote the obvious first draft, an array
ordered from the most to the least recently used entry (`findIndex` to look up, `splice` + `unshift` to touch, a sweep that
scans everything), and ran it against the real tests in a temporary copy:

```text
✖ 200,000 operations on a cache of 50,000 entries finish within the time budget (3095.8291ms)
AssertionError [ERR_ASSERTION]: only 16400 of 200000 operations finished within 3000 ms
```

The other 48 tests pass: the behavior is right, only the cost is wrong, because `findIndex`, `splice` and `unshift` each
scan or shift up to n elements, per call. A separate timing run (20,000 half-`get`, half-`set` operations on a pre-filled
cache, several runs on this machine) agrees: the array draft took roughly 0.3-0.6 s at 1,000 entries and 14-20 s at 50,000,
so its cost per operation grows with the cache size, while the reference stayed at 7-31 ms at every size. A `Map` for the lookup fixes only half of it: a
Map-based LRU whose ttl sweep loops over every entry passes the first scale test and all 16 Phase 2 tests (49 of 50 pass)
and fails the second, because with about 15,000 live entries every one of the 200,000 calls walks all of them:

```text
✖ 200,000 operations on a nearly full cache with a ttl finish within the time budget (3030.6008ms)
AssertionError [ERR_ASSERTION]: only 33600 of 200000 operations finished within 3000 ms
```

**The insight.** All entries share one ttl, so the order of writing *is* the order of expiry. Only the oldest write can be the
next to expire: look at one list tail and pop while it is expired. That is the `#sweep()` above, **O(1) amortized** per call.

**How the tests check it.** Each scale test runs its workload under a wall-clock budget (3000 ms, checked every 100
operations, so a slow implementation fails after about 3 s instead of hanging), then compares the final state with an
independent model: the first compares the key order with a `Map` model (length first, then the *first* mismatch, never a deep
equal of 50,000 keys); the second checks that no stale key is cached, that nothing written in the last 500 ms is missing and
that thousands of evictions and expirations happened. On this machine the reference ran the budgeted loop in 67-441 ms over
many runs, at least 6x under the budget (the first test takes 0.36-0.9 s in all, because it then replays the workload on
the model). The end of `npm test` in `solution/`:

```text
ℹ tests 50
ℹ suites 0
ℹ pass 50
ℹ fail 0
```

## Using the AI assistant on this problem

Treat the assistant as a fast junior pair: it drafts, you decide, the tests referee. Give it a small scope: the code, the
contract and the failing output.

| Step | Delegate | Keep for yourself |
|---|---|---|
| Orient | A summary of `lru-cache.js`; "which methods read `tail`?" | Reading the 172 lines; writing the invariants |
| Reproduce, root cause | The repro script; a second opinion on your hypothesis | Forming the hypothesis; confirming it with the repro |
| Fix | A 1-3 line diff you described | Cause vs symptom; re-running **all** tests; comparing names |
| TTL design | Options with a cost per call | The choice and the invariant it relies on |
| `peek`, `resize`, `stats` | The boilerplate, with the contract pasted | Checking `peek` touches nothing and `resize` validates first |
| `getOrLoad` | A first draft, with the race list as constraints | The review: sync loader, falsy value, rejection, stale result |
| Scale, extra tests | The benchmark script; edge-case ideas | Reading the numbers; picking the few tests that matter |

Bad prompt → good prompt (each good one carries the code, the contract and the failing output):

```text
BAD   Fix the failing tests.
GOOD  Read src/linked-list.js and src/lru-cache.js (pasted). List the invariants between the Map and the list and flag any
      method that could break one. Do not change code yet.

BAD   get is broken.
GOOD  Test "an entry that was just read survives the next evictions" fails: after adding d: got "d c b", want "d a c".
      keys() is right after get('a') but the next eviction removes a. keys() walks head, eviction reads tail. Which
      DoublyLinkedList methods can leave tail stale? Point at lines; do not rewrite the file.

BAD   Add ttl to my cache.
GOOD  Contract: expired when now() >= writtenAt + ttlMs, lazy, no timers, one ttl for all entries. Compare a scan-all
      sweep, a second list in write order and a second Map by cost per call and by what changes in set, delete, clear
      and resize. Recommend one; I decide.

BAD   Add getOrLoad that dedupes concurrent loads.
GOOD  Contract (README section pasted). The loader may return a value, a promise or throw synchronously; a throwing loader
      must not make getOrLoad throw. Falsy cached values are hits. A failed load rejects every waiter and is not cached.
      A set, delete or clear during a load wins over its late result. List what you handle and what you do not.

BAD   Make it faster.
GOOD  Test fails: "only 33600 of 200000 operations finished within 3000 ms" (capacity 15,000, ttl 30 s, fake clock +1 ms per
      call). Here is #sweep. What does each public call cost in terms of the live entries? Propose the smallest change
      that makes it O(expired) and name the invariant it relies on.
```

**AI traps on this problem**, each reproduced against the real tests:

**Trap 1 — watching the count, not the names (Phase 1).** After the Bug 2 fix the suite stays at 22 pass while a *different*
test goes red. A hurried candidate (or assistant) reads "no progress" and rewrites the code again or edits a test. Catch: diff
the list of failing names between runs and keep `test/` untouched.

**Trap 2 — shortcuts the visible tests nearly forgive.** A `setTimeout` per entry (10 red tests, a run of about 32 s) and a
scan-all sweep (49 of 50 pass) look fine until you time them; `if (cached)` instead of checking the entry drops cached `0`,
`''`, `false` and `null` (1 test red). Catch: ask "cost per call as a function of n?", time the whole run, try falsy values.

**Trap 3 — a plausible `getOrLoad` draft with several defects.** This chain makes 6 tests red:

```js
const promise = loader(key).then((value) => {
  this.set(key, value);
  return value;
});
this.#inFlight.set(key, { promise });
promise.finally(() => this.#inFlight.delete(key));
return promise;
```

`loader(key).then` assumes a promise: `TypeError [Error]: loader(...).then is not a function` for sync loaders (4 tests), and
a synchronous throw escapes (`Got unwanted exception: getOrLoad must return a rejected promise instead of throwing`). The
`set` is unconditional: `a late load result must not overwrite a newer write`, `'stale' !== 'fresh'`. The `.finally()` line is
trap 4. Catch: before you trust a draft, run it against a checklist: sync value, sync throw, falsy value, a rejection nobody
handles, a `set` during the load, a `delete` followed by a new load.

**Trap 4 — the `.finally()` branch.** `promise.finally(...)` returns a *second* promise that rejects with the same error, and
nobody handles it. I kept an otherwise correct `getOrLoad` and only swapped its `try/finally` for that chain: every named test
is green and the *file* is red, with `Test "a failed load rejects every waiter, is not cached, and is retried" ... generated
asynchronous activity after the test ended ... triggered an unhandledRejection event.` Node 15+ crashes a process on that.
Catch: read the summary and the exit code, not only the ticks; do the cleanup in `try/finally` inside the async function.

**Trap 5 — leaving Bug 1 half-understood.** I reverted only Bug 1's line in the finished solution and ran the second scale
test on its own (`node --test --test-name-pattern "nearly full cache" "test/phase3-getorload.test.js"`). The first two lines
of the output:

```text
Aborted: no progress for 8 s. Is there an infinite loop in the code under test? Run one test at a time with --test-name-pattern to find it.
✖ test\phase3-getorload.test.js (9211.9566ms)
```

The suite's watchdog ended the hang after about 9 s. The cause: the expiry list is a second `DoublyLinkedList`, so it inherits
the stale `tail`. A short probe (capacity 3, ttl 10, a fake clock: set `a`, `b`, `c`, overwrite `a`, move the clock to 100,
read `size`) printed `onEvict a expired` six times, then `stopped: more than 6 events` (its own exit on the 7th event): the
sweep keeps finding the same expired node. The solution prints `b`, `c`, `a`, `size 0`. Catch: fix a cause in the layer where
it lives (the list), and to find a hang run one test at a time with `--test-name-pattern`.

**If the assistant is weak, chat-only, restricted, or refuses to point at the bug,** do not wait for it: (1) narrow the
question ("which statements read `tail`?") or paste only the 20 lines and the failing assertion; (2) use it as a rubber duck
and ask it to *refute* your hypothesis; (3) go manual with the throwaway script, `keys()` and `list.tail.key` printed after
every step, and one test at a time with `--test-name-pattern`; (4) whatever it produces, the 50 tests referee, and mutating
the code (flip `<=`, delete the `else this.tail` line) tests your own tests; (5) if it is wrong twice, stop prompting, fix by
hand and say so.

## What to say out loud

* "Before I touch anything: a `Map` plus a doubly linked list, 172 lines. The invariant is that both hold the same entries
  and list order is recency order. I run the tests and read the shape of the failures first."
* "Four red tests in Phase 1, all about order after `get` and `set`; the Phase 2 and 3 reds are missing features. I start with
  the one where a just-read entry is evicted."
* "`keys()` is right but eviction is wrong, and they read different ends of the list, so I suspect `tail` after
  `moveToFront`. I confirm with a five-line script before I change code."
* "The pass count did not change but a different test is red, so I read names, not counts: the overwrite path evicts before
  the lookup, and that was hiding a third bug."
* "For expiry I want one `#sweep()` at the top of every public method. I ask the assistant to compare three structures by cost
  per call and I choose: one ttl means write order is expiry order, so a second list gives O(1)."
* "The draft passes the visible cases but calls `loader(key).then` and chains `.finally()`: that breaks sync loaders and
  leaves an unhandled rejection. I keep its shape and replace those two parts."
* "I run the whole suite after every change, and I flip `<=` to `<` in the sweep to see that a test notices. Everything is
  O(1) amortized except `resize` O(evicted) and `keys`/`clear` O(n); next I would harden `onEvict` and the clock."

## Likely follow-ups from the interviewer

* **`onEvict` throws or calls `cache.set`?** By reading the code (not tested): `#remove` detaches the entry *before* it calls
  the callback, so the cache stays consistent, but the operation that triggered the eviction is abandoned half-way (a `set`
  would not store its value). To make it atomic, collect the events and deliver them in a `finally` after the state change.
  The contract forbids modifying the cache from the callback.
* **The clock goes backwards?** (Reasoning only, not tested.) The expiry list assumes write order = expiry order; after a
  jump back a newer entry can expire earlier than the tail and linger behind it. Nothing crashes. Use a monotonic clock, or
  clamp `now` to the largest value seen.
* **Memory per entry; could one `Map` do both jobs?** One `Map` slot, one `Entry` and, with a ttl, one expiry node: O(n) with
  about three objects per entry. Yes: two `Map`s whose insertion order is recency order and write order, re-inserting on
  each use; my variant passes all 50 tests, at the price of delete + set churn on every read.
* **1,000 concurrent calls for one cold key?** One load runs and 1,000 callers share its promise. By reading the code, a
  loader that never settles keeps later callers joining it until a `set`, `delete` or `clear` of that key detaches it, so add
  a timeout or an abort signal to the loader.
* **Entries with a weight in bytes?** Keep a total weight; in `set` and `resize` evict from the tail while the total exceeds
  the budget (an overwrite changes the weight too); decide what an entry heavier than the whole budget does.
* **A known gap in the reference?** A loader that calls `getOrLoad` for its *own* key synchronously finds the token before its
  `promise` is assigned and gets `null` back (I ran it: `inner call returned: object null`). It is a cycle (the loader would
  wait for itself) and outside the contract. A fix: create the promise first, with `Promise.withResolvers()`, and register it.

## Self-check rubric

| Area | Strong signal | Weak signal |
|---|---|---|
| Problem solving | Writes the invariants first; names three separate causes; picks the expiry structure by cost per call | Edits until green; keeps the O(n) first draft |
| Code quality | One exit path (`#remove`), one choke point (`#sweep`), small diffs, tests untouched | `onEvict` calls in four places, timers, flags |
| Verification | Whole suite after every fix; reads names, not counts; mutates the code; measures before optimizing | Runs only the failing test; trusts "should work" |
| Communication | Hypothesis → check → result, aloud; says what was kept or rejected from the assistant | Silent typing, or reads the assistant's output aloud |
| AI collaboration | Small prompts with code, contract and output; asks for options, decides | "Make all tests pass"; pastes whole rewrites unread |

## Reference solution map

| File in `solution/` | Versus `starter/` | What changed |
|---|---|---|
| `src/linked-list.js` | 1 line | `else this.tail = node.prev;` in `moveToFront` (Bug 1) |
| `src/lru-cache.js` | rewritten (112 → 220 lines) | Bugs 2 and 3 in `set`; `#sweep`, `#restartTtl`, `#remove`; `peek`, `resize`, `stats`, `getOrLoad` |
| `src/index.js`, `package.json` | identical | |
| `test/` (5 files) | identical | Phase tests, `helpers.js`, `watchdog.js` |
