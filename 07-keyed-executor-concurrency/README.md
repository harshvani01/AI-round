# 07 · Keyed Executor (Per-Key Ordered Concurrency)

> **Modeled on:** Microsoft's AI-assisted coding round (some teams allow AI in exactly one round; tasks reported by candidates: "fix the bugs in a
> concurrent queue", "an executor that keeps tasks with the same key in order") · **Language:** Node 22+ ·
> **Difficulty:** Hard · **Time box:** 60 min · **Skills:** async concurrency, promise chains, semaphores, ordering guarantees,
> error isolation, resource leaks, deterministic async tests

## Scenario

You have joined the team that owns the delivery engine of a notification service. `KeyedExecutor` runs async jobs (send an email,
call a push provider) under two rules: jobs with the same **key** (a user id) run **strictly one at a time, in submission order**;
jobs with different keys run in parallel, up to a **global concurrency limit**. Every job gets its own promise, and one job's
failure must never affect another job.

On a normal day it works. In production, deliveries sometimes get stuck after provider errors and memory use creeps up. The team
also wants a clean `shutdown()` for deploys and some confidence that the executor survives load.

> In C#, Java or Python the same problem is built with `SemaphoreSlim` / `Channel<T>`, `ExecutorService` / `BlockingQueue` or
> `asyncio.Semaphore` / `asyncio.Queue`. The bugs and design questions below are language-independent; only the vocabulary changes.

## The repo you are given

```
starter/
├── package.json                # ESM, no dependencies
├── src/
│   ├── keyed-executor.js       # LOGIC: KeyedExecutor (submit, onIdle, stats, shutdown stub)
│   ├── semaphore.js            # LOGIC: tiny FIFO counting semaphore, acquire() -> Promise<release>
│   └── errors.js               # DATA: ExecutorClosedError, CancelledError (used from Phase 2)
└── test/
    ├── helpers.js              # deferreds, flush(), a gated-job harness, a virtual clock, a seeded RNG
    ├── phase1-core.test.js     # Phase 1 (20 tests)
    ├── phase2-design.test.js   # Phase 2 (14 tests)
    └── phase3-scale.test.js    # Phase 3 (5 tests)
```

The public API:

```js
const executor = new KeyedExecutor({ concurrency: 4 });  // RangeError unless a positive integer; default 4
executor.submit(key, task);   // task: () => value | Promise<value>; returns a promise for that task's outcome
executor.onIdle();            // a promise that resolves once nothing is queued or running
executor.shutdown({ graceful: true });   // Phase 2 (a stub for now)
executor.stats();             // { queued, running, trackedKeys, completed, failed }, plus cancelled in Phase 2
```

Three rules must hold at every moment:

1. Jobs with the same key start in submission order, and each starts only after the previous one has settled.
2. At most `concurrency` tasks run at once, across all keys.
3. Every promise returned by `submit` settles, with the outcome of its own task and nothing else.

## Set up and run the tests

From the `starter/` folder (Node 22+, no dependencies to install):

```powershell
node --test "test/*.test.js"                               # everything (or: npm test)
node --test test/phase1-core.test.js                       # one file
node --test --test-name-pattern "shutdown" "test/*.test.js"   # only tests whose name matches
node --test --test-reporter=spec "test/*.test.js"          # readable output when piped (the default in a terminal)
```

**Where you start: 39 tests, 23 failing.** The tests never `await` a promise that might not settle (they look at it after a few
event-loop turns) and the Phase 3 tests have a timeout, so a broken executor produces a failing test within seconds, not a hung process.

## Your task

In a real round you would be given the phases one at a time. Pace yourself the same way.

### Phase 1 — Make the core correct (~15 min)

`test/phase1-core.test.js` has 20 tests and 6 of them are red; all 20 should pass. There is more than one root cause, and they mask
one another: a test can be red because of something that went wrong earlier in the same run. Find and fix the causes, not the
symptoms. Do not edit the tests.

Be ready to explain what each failing test sets up (the tests control interleavings with deferred promises, not timers) and which
promise it is waiting for.

### Phase 2 — A better scheduling rule, then `shutdown` (~25 min)

**2a. A slot belongs to a job that is running.** With `concurrency: 2`, submit `A1`, `A2`, `A3` (key `a`) and then `B1` (key `b`).
`A1` runs, `A2` and `A3` wait for their turn, and `B1` must start immediately: only one job is running. In general, whenever a slot is
free and some key has a job that is allowed to start, a job starts. Per-key order and the global limit still hold.

**2b. `shutdown({ graceful = true } = {})`** returns a promise. From the moment it is called:

* `submit` never throws and never runs the task: it returns a promise that rejects with `ExecutorClosedError`;
* `graceful: true` — every job submitted earlier still runs, in the normal order; the promise resolves once nothing is queued or running;
* `graceful: false` — jobs that have not started reject right away with `CancelledError` and never run; jobs that are running are
  left to finish, and the promise resolves only after they have;
* a failing job does not make `shutdown` reject; on an idle executor it resolves right away; calling it twice is harmless, and a
  forced shutdown after a graceful one cancels whatever is still queued.

**2c. `stats()`** must be accurate at every moment:

```js
{ queued, running, trackedKeys, completed, failed, cancelled }
```

`queued` = submitted but not started (waiting for its key or for a slot); `running` = started and not yet settled; `trackedKeys` =
keys that still have queued or running jobs; `completed`, `failed` and `cancelled` = cumulative outcomes. A cancelled job is neither
failed nor completed. `cancelled` is new.

### Phase 3 — Survive production load (~15 min)

`test/phase3-scale.test.js` replays five production-like scenarios. They use deferred promises, a virtual clock and `setImmediate`
ticks (no real sleeps), so they are deterministic. Each carries a wall-clock guard of a few seconds: a stuck or too-slow executor
fails fast instead of hanging the run.

1. **Error storm:** 20,000 jobs that all fail, queued on one key behind a running job, then one more job: it must still run and resolve.
2. **Throughput:** 20,000 jobs over 50 keys, `concurrency: 8`, seeded random durations, about 5% failing: per-key order, never more
   than 8 at once, a total virtual time close to the ideal, exact stats, nothing left tracked.
3. **Fairness:** `concurrency: 2`, two hot keys with 300 queued jobs each, plus five keys with a single job: the single jobs must not
   wait for the hot backlogs to drain.
4. **Blocked backlog:** a key with a 60,000-job backlog stuck behind a job that never finishes must not slow down 10,000 jobs on other
   keys, and accepting a job must stay cheap however long the backlog is.
5. **Many keys:** 10,000 jobs on 10,000 different keys finish within the limit.

Before changing code, say out loud what one `submit` and one job completion cost in your design, as a function of the backlog size.
Do not break Phases 1 and 2.

## Ground rules

* The AI assistant is allowed and expected, as in the real round. You own every line you keep: be able to explain it without the assistant.
* Read the code and the tests before you prompt. Run the tests after every small change, not just at the end.
* Do not edit the existing tests (adding your own, in a new file, is encouraged). Keep the public API; optional arguments are fine.
* No sleeps, timers or polling loops, in the executor or in your tests: use deferred promises and `await flush()` (see `test/helpers.js`).
* A task is started asynchronously, never inside the call to `submit()`. The tests read `stats()` and observe jobs after `await flush()`.
* Tasks may call `submit` themselves, including for their own key. No dependencies.

## What the interviewer is watching

* **Problem solving:** do you state the invariants (order per key, global limit, every promise settles) and ask "who releases what,
  and when?" before you change anything?
* **Debugging method:** reproduce with a controlled interleaving, hypothesize, confirm, fix the cause. Bugs that mask each other are
  fixed one at a time, re-running everything after each fix.
* **Clarifying questions:** what should `submit` do after `shutdown`? What does a second `shutdown` mean? Is a cancelled job a
  failure? This README answers them; would you have asked?
* **Design and complexity without the AI:** can you explain why your design keeps `submit` and job completion cheap, and compare it
  with the alternatives?
* **Verification:** deterministic tests (deferreds, no sleeps), a failing test of your own before a fix, and the habit of asking
  "would this test have caught the bug?"
* **AI collaboration:** small prompts with context; you catch plausible but wrong concurrency code (a swallowed error, a global lock,
  a double release) instead of pasting it.

## Stretch questions

1. A task can hang forever. Add a per-job timeout or an `AbortSignal`. What does "running" mean for a job that timed out but whose work
   continues?
2. Add priorities or per-key weights. How does your fairness rule change, and what can starve now?
3. `submit` accepts unbounded work. Add backpressure: reject, wait or drop? What does the caller see?
4. Run the same contract across several processes: how do you route a key to one owner, and what ordering survives a crash or a retry?
5. Port the design to threads (Java `ExecutorService` + `ConcurrentHashMap`, C# `Channel<T>` per key). Which races does single-threaded
   JavaScript hide from you?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Run one test file at a time. When a test says a job "never settled", find *which* promise is stuck and ask who was supposed
  to settle it, and what that code does when an earlier job failed.
* Hint 2: Draw the life of one job as a timeline from `submit` to its last line, and mark what it holds (a slot, a map entry, a
  counter) at each point. Compare it with the `A1 A2 A3 B1` example.
* Hint 3: For Phase 3, ask what each design costs when the backlog is huge: do you ever search a list for the next job, do you ever
  recurse on completion, and when is a per-key structure deleted?

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
