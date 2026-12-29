# Solution & approach — 07 Keyed Executor (Per-Key Ordered Concurrency)

> **Spoilers.** Try [README.md](README.md) first. Reference code: [`solution/`](solution/).

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Two files, 132 lines. Draw the life of one job and write next to each step what the
   job *holds*: its turn in the line of its key, a slot, an entry in the map. Run the 39 tests: 23 are red. The 6 red
   ones of Phase 1 all have a job that failed or a key that has nothing left to do.
2. **Fix the three bugs (5 to 15).** Write a short script: one job that fails, one behind it with the same key, one with
   another key. *Ask yourself: who gives this back if the job fails?* Nobody. The turn and the slot come back only after
   a success, and the entry in the map never does. Red tests: 23, 21, 18, 15.
3. **The better rule (15 to 25).** *Ask yourself: does a job that has to wait need a slot already?* No. So wait for your
   turn first, and take the slot after that. Red: 10.
4. **`shutdown` (25 to 40).** You cannot cancel what you cannot find, and a chain of promises has no list of the jobs
   that wait. Either add such a list to the code you have, which is the smaller change, or give every key its own queue,
   which is what the reference does. Choose one and say why. Red: 0 with both, if the next step is right as well.
5. **Many waiting jobs (40 to 55).** *Ask yourself: what does one `submit` cost while 60,000 jobs are waiting?* It must
   not look at any of them. The reference keeps one queue of the keys that can start something now. It takes the first
   key, starts one of its jobs, and puts the key at the *end* of that queue when the job is done. Nothing is ever
   searched, and no key waits forever.
6. **Wrap up (55 to 60).** Say what each step costs, and what you cannot do: a running job cannot be stopped, so even a
   forced `shutdown` waits for it.

## TL;DR

* **Bug 1 — a failure poisons its key.** The next job on a key waits on the previous job's *result promise*; when that rejects, the next
  job is skipped and rejected with the old error, never reaches `#run`, and `queued` never drops: `onIdle()` hangs.
* **Bug 2 — a failed job never returns its slot.** `release()` runs only on success; after `concurrency` failures every key is stuck.
* **Bug 3 — keys are never forgotten.** `#chains` is only ever `set`, so `trackedKeys` only grows (the memory creep of the story).
* **Design flaw.** A job takes a global slot *before* it waits for its key's predecessor, so jobs that cannot run yet hold slots and
  starve runnable jobs on other keys. A slot belongs to a *running* job.
* **`shutdown` / `cancelled`.** A promise chain cannot be listed or cancelled. Two designs pass all 39 tests: keep the chain and add a
  registry of waiting jobs, or (the reference) give every key a **lane**: a FIFO, a queue of runnable lanes and plain counters.
* **Phase 3 insight.** Keep every operation O(1) in the backlog: never scan a list for "what can run", serve runnable keys round robin,
  never recurse on completion. Memory is O(queued jobs + active keys).

## How the code fits together

```mermaid
flowchart LR
    Submit[submit] --> Lane[Lane per key with a FIFO of jobs]
    Lane --> Ready[Ready queue of idle lanes]
    Ready --> Pump[pump while a slot is free]
    Pump --> Run[run one job]
    Run --> Settle[settle the promise and update counters]
    Settle --> Lane
    Settle --> Pump
    Shutdown[shutdown] --> Cancel[cancel queued jobs]
    Cancel --> Lane
```

A lane exists only while it has a job queued or running (`trackedKeys` counts lanes) and sits in `#ready` exactly when it is idle and
has work. `#pump` is the only place a job starts: after every `submit` and every completion. The README's rules map onto the lane
(order), `#running < #limit` (limit) and the single `finally` in `#run` (everything settles). The starter is a chain plus a semaphore.

## Step 0 — Orient before you touch anything (first 5 minutes)

1. Read `package.json` (ESM, no dependencies), all of `src/keyed-executor.js` (99 lines) and `src/semaphore.js` (33). Draw one job's
   life — `submit` → slot → the key's predecessor → `#run` → settle — and mark what it *holds* at each step: a slot, a map entry, a counter.
2. Skim `test/helpers.js`: `deferred()` (a promise you settle by hand), `flush()` (a few `setImmediate` turns), `harness()` (named
   jobs gated on deferreds). The tests never sleep; they decide when each job finishes. Read the test *names*, then run everything with
   `cd starter` and `node --test --test-reporter=spec "test/*.test.js"`. Real output, trimmed (timings vary from run to run):

```
✔ submit resolves with the value the task returns (4.3097ms)
… 13 more ✔ (Phase 1) …
✖ a failing job does not stop later jobs on the same key (1.2497ms)
✖ onIdle resolves after failures and the counters add up (2.3553ms)
✖ a failed job does not block a job on another key when concurrency is 1 (1.231ms)
✖ keeps accepting work after more failures than the concurrency limit (1.1949ms)
✖ a task that throws synchronously does not block a job on another key (1.0947ms)
✖ keys are forgotten once their jobs are done (1.396ms)
… 17 more ✖ and 2 ✔ (Phases 2 and 3) …
ℹ tests 39
ℹ pass 16
ℹ fail 23
```

The red tests are not random. `phase1-core`: 6 of 20, each with a job that **failed** or a key that went **idle**. `phase2-design`: 13
of 14 (3 about scheduling and `stats`, 10 about `shutdown`, whose stub throws). `phase3-scale`: 4 of 5; the green one (10,000 keys) is a guard.

## Phase 1 — Debugging: three bugs, one trigger

All three bugs fire when a job *fails* or a key goes idle, so they mask one another and one test can be red for two reasons. A scratch
script (`starter/scratch.mjs`, not a test) separates them: `concurrency: 2`, a failing job A1 and a second job A2 on one key, and a job
Z1 on another key.

```js
import { KeyedExecutor } from './src/keyed-executor.js';

const tick = () => new Promise((r) => setImmediate(r));
const flush = async () => { for (let i = 0; i < 4; i++) await tick(); };

const executor = new KeyedExecutor({ concurrency: 2 });
const log = [];
const note = (name) => (p) =>
  p.then(() => log.push(`${name} ok`), (e) => log.push(`${name} rejected: ${e.message}`));
note('A1')(executor.submit('u1', async () => { log.push('A1 start'); throw new Error('boom'); }));
note('A2')(executor.submit('u1', async () => { log.push('A2 start'); }));
note('Z1')(executor.submit('z', async () => { log.push('Z1 start'); }));
await flush();
const { queued, running, trackedKeys, completed, failed } = executor.stats();
console.log(log.join(' | '));
console.log({ queued, running, trackedKeys, completed, failed });
```

Real output for the starter and for scratch copies with only one fix applied (a label added in front of each run):

```
starter      A1 start | A1 rejected: boom | A2 rejected: boom
             { queued: 2, running: 0, trackedKeys: 2, completed: 0, failed: 1 }
poison only  A1 start | A1 rejected: boom | A2 start | Z1 start | A2 ok | Z1 ok
             { queued: 0, running: 0, trackedKeys: 2, completed: 2, failed: 1 }
slot only    A1 start | Z1 start | A1 rejected: boom | Z1 ok | A2 rejected: boom
             { queued: 1, running: 0, trackedKeys: 2, completed: 1, failed: 1 }
all three    A1 start | Z1 start | A1 rejected: boom | A2 start | Z1 ok | A2 ok
             { queued: 0, running: 0, trackedKeys: 0, completed: 2, failed: 1 }
```

* **Starter:** A2 is rejected with A1's error and never starts (poison). Z1, on *another key*, never starts either: both slots are
  gone, because every skipped job also skips its `release`.
* **Poison only:** the wedge vanishes, but A1's slot is still lost and it bites after `concurrency` failures. **Slot only:** the
  executor survives, but A2 is still wrongly rejected with `boom`.

Applied alone to the starter (16 passing), the poison fix gives 18 passing, the slot fix 19 and the key fix 17 (it changes no log line,
only `trackedKeys`, 2 → 1): each turns only its own tests green. All three give 24, because the 20,000-failure storm and the 50-key
throughput test need all three. I apply them poison → slot → keys (23 → 21 → 18 → 15 failing): the poison reproduces with one key.

### Bug 1 — a failure poisons the key

* **Symptom.** `A2 should start after A1 failed: got [ 'A1' ], want [ 'A1', 'A2' ]`, and `onIdle never resolved`.
* **Hypothesis.** A job waits on `#chains.get(key)`, the promise handed to the *caller*. When A1 rejects,
  `previous.then(() => this.#run(task))` is skipped, so A2 rejects with A1's error without running and `queued` is never decremented.
* **Confirm.** The `starter` lines above: `A2 rejected: boom` with no `A2 start`, and `queued: 2`.
* **Root cause.** The ordering chain *is* the caller-facing promise, so one job's outcome decides the next job's fate (rule 3).
* **Fix.** Chain on a promise that cannot reject; keep handing the real one to the caller:

```diff
-    this.#chains.set(key, result);
+    this.#chains.set(key, result.catch(() => {}));
     return result;
```

* **Why it is easy to miss.** The success-path tests never reject anything. `.catch(() => {})` is fine on this *internal* copy; on the
  promise you return it would be the swallowed-error trap.
* **Re-run.** `ℹ pass 18` / `ℹ fail 21`: `a failing job does not stop later jobs on the same key` and
  `onIdle resolves after failures and the counters add up` are green.

### Bug 2 — a failed job never gives its slot back

* **Symptom.** `B1 never ran after A1 failed` (concurrency 1), `job d never settled` after more failures than slots, `job b never
  settled` for a task that throws synchronously. In all three, *another key* is stuck.
* **Hypothesis.** Keys share only the semaphore, so a slot is not returned; `release()` sits in a `.then(value => …)`.
* **Confirm.** The `slot only` line: Z1 runs now. (With the poison fix alone these three tests stay red.)
* **Root cause.** A rejection skips the success-only `.then`, so the permit is held for ever.
* **Fix.** Release in a `finally`:

```diff
     const result = this.#semaphore.acquire().then((release) =>
-      previous
-        .then(() => this.#run(task))
-        .then((value) => {
-          release();
-          return value;
-        }),
+      previous.then(() => this.#run(task)).finally(release),
     );
```

* **Lesson.** Release what you acquire in a `finally`; nobody tries the failure path by hand. **Re-run:** `ℹ pass 21` / `ℹ fail 18`.

### Bug 3 — keys are never forgotten

* **Symptom.** `idle keys must not be remembered`, `2 !== 0`: the memory growth of the story.
* **Hypothesis.** `trackedKeys` is `#chains.size` and nothing ever deletes from `#chains`.
* **Confirm.** Three jobs on `k1`, `k2`, `k3`, then `await executor.onIdle()`, one tick, `stats()`:
  `{ queued: 0, running: 0, trackedKeys: 3, completed: 3, failed: 0 }`.
* **Root cause.** The map is write-only.
* **Fix.** Delete the entry when the *last* job of the key finishes: compare with the tail you stored.

```diff
-    this.#chains.set(key, result.catch(() => {}));
+    const tail = result.catch(() => {});
+    this.#chains.set(key, tail);
+    tail.then(() => {
+      if (this.#chains.get(key) === tail) this.#chains.delete(key);
+    });
     return result;
```

* **Why it is easy to miss.** The obvious `this.#chains.delete(key)` when *a* job finishes is wrong: a newer job may already be chained
  on it. The variant that does that fails `A3 must wait for A2: got [ 'A1', 'A2', 'A3' ], want [ 'A1', 'A2' ]`.
* **Re-run.** `ℹ pass 24` / `ℹ fail 15`: all 20 Phase 1 tests are green, plus the 10,000-key guard and the storm and throughput tests.

## Phase 2 — A better scheduling rule, then `shutdown`

**Requirements in your words.** (1) A slot belongs to a *running* job: whenever a slot is free and some key has a job that may start,
one starts; order and the limit still hold. (2) After `shutdown`, `submit` returns a rejected promise and never throws; graceful drains
everything; forced rejects queued jobs with `CancelledError`, lets running ones finish and resolves after them; a failing job never
rejects `shutdown`; calling it twice is harmless. (3) `stats()` gains `cancelled`, which is neither `failed` nor `completed`. Questions
for the interviewer if the README were silent: reject or throw after shutdown? Are running jobs interrupted? Is a cancelled job a failure?

### 2a — Wait for your turn, *then* take a slot

A1, A2, A3 on `a` and B1 on `b`, `concurrency: 2`, tasks that never settle, two ticks: what started, and what does `stats()` say?

```
Phase 1 fixed        [ 'A1' ]        { queued: 3, running: 1, trackedKeys: 2, completed: 0, failed: 0 }
slot after the turn  [ 'A1', 'B1' ]  { queued: 2, running: 2, trackedKeys: 2, completed: 0, failed: 0 }
```

In the first line A2 holds the second slot while it waits for A1, so B1 waits for a slot with one job running. Take a resource as late
as possible and give it back as early as possible:

```diff
-    const result = this.#semaphore.acquire().then((release) =>
-      previous.then(() => this.#run(task)).finally(release),
-    );
+    const result = previous.then(async () => {
+      const release = await this.#semaphore.acquire();
+      try {
+        return await this.#run(task);
+      } finally {
+        release();
+      }
+    });
```

**Re-run.** `ℹ pass 29` / `ℹ fail 10`: the three flaw tests (`three slots, three runnable keys` failed with `1 !== 3`), the fairness
test and the blocked-backlog test turn green. Reverting this one diff turns exactly those five red again.

### 2b — `shutdown` and `cancelled`: two designs that pass all 39 tests

A promise chain cannot be listed or cancelled, so to cancel "the jobs that have not started" you must be able to *find* them.

**Option A — keep the chain, add a registry.** The caller's promise becomes a separate `new Promise` whose `resolve`/`reject` live on a
`job` object, so the chain never rejects and poison cannot return. Every job also sits in a `#waiting` set until it starts, and a forced
`shutdown` rejects those with `CancelledError` and flags them; a flagged job still passes through the chain, sees its flag and returns.
I ran this in a scratch copy (127 + 33 lines, 39/39). In the `try` of the 2a code, `return await this.#run(task)` becomes:

```js
        if (job.cancelled) return;
        this.#waiting.delete(job);
        await this.#run(job, task);
```

**Option B — lanes (the reference, 149 lines, no semaphore).** Plain data: each key owns a lane (a FIFO plus a `busy` flag), idle lanes
with work wait in `#ready`, and `#pump` starts jobs while a slot is free. `submit` finds or creates the lane and ends with:

```js
      lane.queue.push({ task, resolve, reject });
      this.#queued++;
      if (!lane.busy && lane.queue.length === 1) {
        this.#ready.push(lane);
      }
      this.#pump();
```

```js
  #pump() {
    while (this.#running < this.#limit && this.#ready.length > 0) {
      const lane = this.#ready.shift();
      const job = lane.queue.shift();
      lane.busy = true;
      this.#queued--;
      this.#running++;
      void this.#run(lane, job);
    }
  }

  async #run(lane, job) {
    // Yield first: a task that throws synchronously must not recurse through #pump.
    await null;
    try {
      const value = await job.task();
      this.#completed++;
      job.resolve(value);
    } catch (error) {
      this.#failed++;
      job.reject(error);
    } finally {
      this.#running--;
      lane.busy = false;
      if (lane.queue.length > 0) {
        this.#ready.push(lane);
      } else {
        this.#lanes.delete(lane.key);
      }
      this.#pump();
      this.#notifyIfIdle();
    }
  }
```

`shutdown` sets `#closed`, calls `#cancelQueued()` unless graceful (it rejects every queued job with `CancelledError`, moves the count
from `queued` to `cancelled` and empties the lanes and `#ready`) and returns `onIdle()`.

| | Chain + registry | Lanes (reference) |
|---|---|---|
| State lives in | promise topology plus a `Set` | a `Map` of lanes, one `#ready` array and counters you can print |
| Cancel | flag plus registry; cancelled jobs still pass through the chain | clear the queues; nothing to unwind |
| Main risk | microtask ordering is hard to see | you own a scheduler: lost wakeups, stale counters (see the table below) |

In a 60-minute round Option A is pragmatic: a small diff on code you already have. I chose B for the reference because the Phase 1
bug classes cannot exist in it (no promise to poison, no permit to leak, the lane is deleted when it empties) and every cost is visible.

**Edge cases.** `submit` after `shutdown` returns a rejected promise: a synchronous throw would escape the caller's `.catch` (a variant
that throws fails `submit must return a rejected promise, not throw`). A forced shutdown cannot interrupt a running task; it waits.
`shutdown` returns `onIdle()`: a failing job cannot reject it and a second call just waits. O(1) per job; forced shutdown O(queued), once.

**Tests you would add** (new file, deferred promises): `shutdown()` then `submit` from inside a running task; a forced shutdown while a
running job later *fails* (`failed: 1`, `cancelled: n`, `shutdown` still resolves); and a seeded fuzz test: random submit / release /
fail / `shutdown` steps applied to the executor and to a sequential model, comparing start order and `stats()` after every step.

If you write the scheduler yourself, these are the likely slips. I broke the reference in each way and ran all 39 tests on the copy:

| Break | Pass / fail | First red test says |
|---|---|---|
| Poison back: a failure rejects the lane's queued jobs | 34 / 5 | `A2 should start after A1 failed` |
| Slot leak back: `running--` only on success | 31 / 8 | `onIdle never resolved` |
| Off by one: `<=` instead of `<` | 28 / 11 | `4 !== 3` in the limit test |
| LIFO: `pop()` instead of `shift()` | 35 / 4 | `got [ 'A1', 'A3' ], want [ 'A1', 'A2' ]` |
| Lost wakeup: no `#pump()` after a completion | 19 / 20 | `got [ 'A1' ], want [ 'A1', 'A2' ]` |
| Stale count: `#pump()` before `running--` | 33 / 6 | `3 !== 4` in the limit test |
| `submit` throws after shutdown | 37 / 2 | `submit must return a rejected promise, not throw` |

Each failing test finished in under 2 s (most in under 100 ms) and each failure block is 11 to 16 lines, mostly Node's fixed property
dump: the tests compare small summaries and report the first difference, never two large arrays.

## Phase 3 — Scale

**Baseline: the natural "Phase 2 solution".** One global pending list, scanned from the front for the first job whose key is idle
(a scratch copy, not in the repo; the scan inside `#schedule`):

```js
    while (i < this.#pending.length && this.#running < this.#limit) {
      const job = this.#pending[i];
      if (this.#runningKeys.has(job.key)) {
        i++;
        continue;
      }
      this.#pending.splice(i, 1);
```

It passes every Phase 1 and Phase 2 test and fails exactly two Phase 3 tests (37 pass / 2 fail; 5 to 9 s in total, depending on load):

```
✔ a storm of 20,000 failing jobs on one key does not wedge the executor (5696.997ms)
✖ hot keys with deep backlogs do not starve keys that have a single job (10.7878ms)
  AssertionError [ERR_ASSERTION]: the last cold-key job was started 605th of 605
✖ a hot key with a blocked backlog does not slow down other keys (1559.6551ms)
  AssertionError [ERR_ASSERTION]: only 14000 jobs accepted after 1553 ms
```

**Count, don't guess.** `submit` and every completion call `#schedule`, which walks past every job whose key is busy. Accepting the
60,000-job hot backlog costs 1 + 2 + … + 60,000 ≈ 1.8×10⁹ iterations, and each of the 10,000 cold submits walks the whole backlog
again (≈ 6×10⁸), so the test gives up after about a second and a half (14,000 to 22,000 jobs accepted, depending on load). The storm test
*passes* but takes 3 to 6 s here against 0.25 to 0.55 s for the reference. The fairness failure has the same root: the hot jobs sit at the
front of the list, so the single-job keys run last.

**The insight.** Replace the search by a data structure: a FIFO per key, plus one queue of the keys that are idle and have work.
`submit` pushes onto a lane (and the lane onto `#ready` if it was idle); a completion puts the lane at the **back** of `#ready` or
deletes it. Nothing is scanned, so `submit` and a completion are O(1) however long the backlog.

* **Round robin.** The lane goes to the *back*. With two slots and two hot keys of 300 jobs each, the last of the five single-job keys
  starts 7th (the test requires it within the first 20). Putting the lane at the front, or letting a lane keep its slot while it
  has work, fails only this test: `the last cold-key job was started 605th of 605`.
* **No recursion.** A task that throws synchronously would finish inside `#run`, whose `finally` calls `#pump`, which calls `#run`:
  one stack frame per queued job. `await null` makes every start asynchronous. The storm test samples the call depth inside the
  tasks, so without the yield it fails with a short message instead of a stack overflow:

```
✖ a storm of 20,000 failing jobs on one key does not wedge the executor (291.0653ms)
  AssertionError [ERR_ASSERTION]: the call stack grows with the backlog: 101+ frames deep
```

* **How the tests check it.** The blocked-backlog test queues 60,000 hot jobs behind one job that never finishes, then 10,000 cold
  keys, and stops with a short message if accepting jobs gets slow (over 1.5 s, checked every 500 submits). Run alone on the reference
  they take 0.25 to 0.55 s (storm), 0.1 to 0.25 s (50 keys), 10 to 30 ms (fairness), 75 to 175 ms (blocked) and 45 to 100 ms (10,000
  keys), depending on load: a wide margin under that guard and the 30 s limit per test.

## Using the AI assistant on this problem

| Step | Delegate to the assistant | Keep for yourself |
|---|---|---|
| Orient | "Summarise each file", "who calls `release`?" | Stating the three invariants; reading `submit` line by line |
| Reproduce | Draft the scratch script (deferreds and `flush()`) | Choosing the scenario and *predicting* the output first |
| Root cause and fix | Explain a promise state; write the 2-line diff once *you* named the cause | The hypothesis, confirmed by the experiment; reviewing who settles what, what is held, what is released |
| Design (`shutdown`) | Compare two designs, list edge cases | Choosing, and asking the interviewer about the semantics |
| Tests, performance | Draft deferred-based tests; suggest data structures | Checking that each new test fails without the fix; counting the cost per operation |

```text
✗ "Here is my repo, fix everything and make the tests pass."
✓ "Read src/keyed-executor.js and src/semaphore.js. Without changing anything, trace submit('u1', failing) then submit('u1', ok):
   which promise does the second job wait on, and in what state does it end?"

✗ "Why is my executor flaky?"
✓ "Write a scratch script, not a test: concurrency 2, a failing job and a second job on one key, a job on another key. Use
   deferred() and flush() from test/helpers.js; print what started and how each promise settled. I will run it."

✗ "Add shutdown."
✓ "I need shutdown({ graceful }): later submits get a rejected promise; forced mode rejects not-yet-started jobs with CancelledError
   and lets running ones finish; it resolves when idle. Compare a registry of waiting jobs with a FIFO per key and name the
   invariant each can break. No code yet."

✗ "Is this correct?"
✓ "Review this diff as a skeptical concurrency reviewer: for every await, what does it wait for and what is held meanwhile? Look for
   a slot released twice or never, a map entry deleted while newer jobs chain on it, an error swallowed before the caller sees it."

✗ "Make it faster."
✓ "How many loop iterations does #schedule do when 60,000 jobs wait behind one running job and 10,000 more keys then submit?
   Propose a structure where submit and completion are O(1) in the backlog and keys are served round robin."
```

**AI traps.** Every row is a variant I ran against the suite (pass / fail in brackets):

| Trap | How it shows up | How you catch it |
|---|---|---|
| Swallow the failure to make the poison go away: `resolve(undefined)` in the `catch` | Callers get `undefined` instead of the error | `job resolved with undefined` (34 / 5) |
| A global lock: `new Semaphore(1)` | Order is perfect and nothing runs in parallel | `jobs with different keys run in parallel` (29 / 10) |
| `#chains.delete(key)` whenever *a* job ends | Looks like the key-leak fix; breaks ordering when jobs are queued | `A3 must wait for A2` (38 / 1) |
| A tail built with `.finally(...)` | The tail rejects: poison is back and Node floods the console | 24 red tests, 5,592 warning lines (15 / 24) |
| Dropping the `await null` yield | A synchronous throw recurses through the scheduler | `101+ frames deep`, from the depth probe in the storm test (38 / 1) |
| A global pending list scanned on every event | Phases 1 and 2 pass | the two Phase 3 failures above (37 / 2) |
| Forced `shutdown` that does not cancel, or does not wait | Queued jobs survive, or `shutdown` resolves early | `A2 should be cancelled right away` (35 / 4), `two jobs are still running` (38 / 1) |

Not run, so warnings only: `Promise.all` per key (it starts every job of the key at once), a `shutdown` built on `Promise.all`, sleeps
or polling loops, and edits to the tests. Read every diff and keep `test/` untouched.

**If the assistant is weak or restricted** (chat only, or it just points at files), keep going yourself: test → hypothesis → scratch
script → one-line fix. The tests name behaviours and the helpers make an experiment about ten lines. Ask narrow factual questions
("what does `.finally` do with a rejection?") instead of "fix it", and ask what each `await` waits for rather than where the bug is.

## What to say out loud

* "Three rules: per-key order, a global limit, every promise settles. I'll find where each is enforced before I change anything."
* "Every red Phase 1 test has a failing job or an idle key in it, so I suspect error handling and cleanup."
* "Hypothesis: the next job chains on the caller's promise, which rejects. I'll confirm with a scratch script before touching code."
* "I'm asking for a diff of this one line only, and I'll read it for who settles what, what is held and what is released."
* "I predicted 18 passing after this fix and got 18, and no other test moved."
* "A slot should belong to a running job. And to cancel waiting jobs I have to find them: a registry, or a FIFO per key."
* "`submit` and a completion should be O(1) in the backlog, so I won't scan a list on every event."
* "With more time: a ring buffer for the queues, per-job timeouts with `AbortSignal`, and a seeded fuzz test against a sequential model."

## Likely follow-ups from the interviewer

1. **Why not `Promise.all` per key?** It starts every job of the key at once, so order is gone; wait for the predecessor instead.
2. **A task hangs forever. What now?** Add a timeout or an `AbortSignal`, and decide whether a timed-out job still counts as running
   (its slot is lost unless you abandon the job). A forced shutdown cannot kill it either.
3. **Why is `shift` a concern?** It is O(n) on very long arrays. Draining one array with `shift()` took about 30 ms for 20,000 elements,
   450 ms for 80,000 and 2 s for 160,000 on my machine (order of magnitude only). A ring buffer per lane makes it O(1).
4. **How would you add priorities?** Several ready queues, or a heap of lanes by priority, plus aging so low priority cannot starve.
5. **Java or C#?** The lanes design needs a lock (or one dispatcher thread) around `submit`, `#pump` and completion; the event loop
   gives you that here. The chain maps to `thenCompose` plus `ConcurrentHashMap`; the identity-checked delete is `map.remove(key, tail)`.
6. **Several processes?** Route a key to one owner (consistent hashing); ordering across a crash needs a durable queue and idempotent jobs.

## Self-check rubric

| Area | You did well if… |
|---|---|
| Problem solving | You stated the three invariants, found all three Phase 1 causes by hypothesis → experiment, and described the flaw as "a slot held by a job that cannot run" |
| Code quality | Release or decrement in a `finally`; the key is deleted exactly when its last job is done; no swallowed errors; no recursion on completion |
| Verification | You re-ran everything after each fix and predicted the count; you added deferred-based tests for the shutdown edge cases; you asked "would this test fail without my fix?" |
| Communication | You said what `submit` and a completion cost, stated the shutdown semantics, and compared two designs |
| AI collaboration | Small scoped prompts with code context; every diff reviewed; at least one plausible-but-wrong suggestion caught; the tests untouched |
| Time | Phase 1 in about 15 min, Phase 2 in about 25, Phase 3 in about 15; moving on when stuck |

## Reference solution map

| File | Status |
|---|---|
| `solution/src/keyed-executor.js` | Rewritten as lanes (149 lines): FIFO per key, `#ready` queue, plain counters, `shutdown`, `cancelled` in `stats()` |
| `solution/src/semaphore.js` | Deleted: the lanes design needs no semaphore |
| `solution/src/errors.js`, `solution/package.json`, `solution/test/*` | Identical to the starter (the test dir is byte-identical) |
