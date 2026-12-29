# Solution & approach — Rate Limiter & Retry Client

> **Spoilers.** Try [README.md](README.md) first. Reference code: [`./solution/`](solution/)

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Read `models.py`, `clock.py` and `tests/helpers.py` first. They show that time is
   fake here, so a test can wait for an hour without waiting. Then read `ratelimit.py`, `retry.py` and `client.py`. Run
   the 46 tests: 23 are red. 8 are the same `TypeError` for a feature that does not exist, 7 are bugs in existing code,
   and 8 are behaviour that is still missing.
2. **Fix the bugs, the limiter first (5 to 15).** The later parts stand on it. Write a script of ten lines that empties
   the bucket and then asks for a token every 50 ms. *Ask yourself: what happens to half a token?* It is thrown away
   every time, so the bucket never fills up. When that is repaired, a tiny rounding error is left over. Red tests: 23,
   21, 20. Then the two quick ones: the number of retries is not the number of attempts (try `max_retries=0`), and only
   five status codes are worth another try. Red: 18, 16.
3. **`Retry-After` (15 to 25).** Decide what should happen for `"3"`, `"0"`, `"soon"` and `"-5"` before you write any
   code. `"0"` means "now", and a careless `if` loses it. Red: 13.
4. **Limits for each endpoint (25 to 40).** *Ask yourself: is a retry a new request for the limit?* Yes. So the waiting
   belongs *inside* the retry loop, not in front of it. And look at both limits before you take a token from either of
   them. Red: 5.
5. **Make it robust (40 to 55).** First the random waiting times (red: 3), then refuse requests that can never be served
   (red: 1), then the memory. *Ask yourself: which entry can I forget without anybody noticing?* A bucket that is full
   again is the same as a new one. Red: 0.
6. **Wrap up (55 to 60).** Say what is still open: with several threads a token can be taken from the global limiter
   while the last one for the endpoint is already gone. Then a request waits longer than it has to, but no limit is
   broken.

## TL;DR

- **Bug 1, limiter timing.** `_refill` truncates with `int()` and still advances `_last_refill`, so every poll
  throws away its fraction of a token; behind that, float noise leaves the bucket a rounding error short even
  after an exact sleep. Fix: exact arithmetic plus one `_wait_for` predicate with a 1e-6 s slack.
- **Bug 2, attempts.** `range(max_retries)` counts attempts, not retries: use `range(max_retries + 1)`.
- **Bug 3, classification.** `status >= 400` retries 404 and 501; use the allow-list 429, 500, 502, 503, 504.
- **Part 2.** `Retry-After` (429 and 503, seconds only, capped at `max_delay`, replaces that retry's backoff,
  `0` is valid) and per-endpoint limits (key `"METHOD route"`, throttle inside the retry loop, check both
  buckets before taking from either, `max_wait` rejects before anything is spent).
- **Part 3.** Full jitter from `policy.rng`, drawn after the cap; `ValueError` unless `0 < n <= capacity`;
  locks; bounded memory by forgetting a bucket once it has been *full* for more than `idle_ttl` (lossless),
  swept lazily at most once per `idle_ttl`.
- **Complexity.** `try_acquire` O(1); registry calls amortised O(1); memory is about the keys of the last two
  TTLs (measured peak: 1,203 buckets, not 50,000). **Method:** group failures by cause, fix in dependency
  order, re-run the whole suite after every change.

## How the code fits together

```mermaid
flowchart LR
    Caller[Caller] --> Client[HttpClient]
    Client --> Retry[call_with_retry]
    Retry --> Attempt[throttle then send]
    Attempt --> Limiter[global TokenBucket]
    Attempt --> Registry[BucketRegistry]
    Registry --> EndpointBucket[TokenBucket per endpoint]
    Attempt --> Transport[Transport]
    Clock[Clock] --> Retry
    Clock --> Limiter
    Clock --> EndpointBucket
```

`HttpClient.request` wraps one `attempt()` (throttle, then send) in `call_with_retry`, so every retry is
throttled again. All time flows through the injected `Clock` and all randomness through `policy.rng`.

## Step 0 — Orient before you touch anything (first 5 minutes)

Read in this order (about 330 lines): `models.py` (the vocabulary), `clock.py` (`FakeClock.sleep()` advances time
instantly and records it in `sleeps`), `tests/helpers.py` (`FakeTransport` records each call with its clock
time; `time.sleep` is patched to fail a test), then `ratelimit.py`, `retry.py`, `client.py`. Run the suite once
before editing. Outputs below are from `python3.12` (written `python`) in `starter\`; Python 3.9 gives the same
counts. Trimmed (header and paths shortened, `^^^^` marker lines and most of the output removed):

```text
.......FF..FFFEEEEEEEEF.F....FFF.F..F...FF...F
======================================================================
ERROR: test_a_retry_goes_through_the_endpoint_limit_again (test_per_endpoint.PerEndpointLimitTests...)
Traceback (most recent call last):
  File ".../tests/test_per_endpoint.py", line 69, in test_a_retry_goes_through_the_endpoint_limit_again
    client = self.make_client(limits={"GET /search": Limit(1, per=1.0)})
  File ".../tests/test_per_endpoint.py", line 13, in make_client
    return HttpClient(self.transport, self.clock, **kwargs)
TypeError: HttpClient.__init__() got an unexpected keyword argument 'limits'
... 7 more ERRORs with the same TypeError, then 15 FAILs, each ending in an AssertionError message ...
----------------------------------------------------------------------
Ran 46 tests in 0.265s

FAILED (failures=15, errors=8)
```

Do not read 23 tracebacks one by one; **group them** by exception type:

```powershell
python -m unittest discover -s tests 2>&1 | ForEach-Object { "$_" } |
  Select-String '^(TypeError|ValueError|AssertionError)' |
  Group-Object { ($_.Line -split ':')[0] } |
  ForEach-Object { "{0,3}  {1}" -f $_.Count, $_.Name }
#  15  AssertionError
#   8  TypeError
```

The eight `TypeError`s are identical and all in `test_per_endpoint.py`: a missing feature, not a bug. The 15
assertion messages sort by the code they describe: 3 limiter timing, 2 attempt count and 2 status classification
(seven failures in existing code), then 3 `Retry-After` and 5 jitter, memory and validation (features). The
other 23 tests are green: your regression net. Say out loud what you will park (the `TypeError`s) and the order
of the rest: limiter, attempts, classification, because the later features stand on top of them.

## Part 1 — Debugging: three bugs (~15 min)

Fix one thing at a time and re-run the *whole* suite. Failures that disappear, and failures that *change*,
tell you what was hiding what.

### Bug 1 — the limiter forgets fractions of a token

**Symptom.** Three red tests in `test_ratelimit.py`:

```text
unexpectedly None : no token after 500 ms of polling every 50 ms at 10/s
False is not true : seed=0: granted 5 requests in 100s, expected about 305
False is not true : case=0 start=86400.5 rate=0.7 n=3: no token after waiting the advertised 4.285714285714286s
```

**Hypothesis.** Polling every 50 ms at 10 tokens/s earns half a token per poll. If `_refill` truncates that
to 0 *and* still moves `_last_refill`, the half token is forgotten on every poll and nobody ever gets one.
**Confirm** with a ten-line script on the fake clock (`repro.py`, next to `httpkit/`):

```python
from httpkit import FakeClock, TokenBucket

clock = FakeClock()
bucket = TokenBucket(capacity=1, refill_per_sec=10, clock=clock)
bucket.try_acquire()  # empty the bucket
for _ in range(4):
    clock.advance(0.05)
    took = bucket.try_acquire()
    wait = bucket.time_until_available()
    print(f"t={clock.now():.2f}s  try_acquire={took}  next_token_in={wait}")

# t=0.05s  try_acquire=False  next_token_in=0.1
# ... and the same at t=0.10, 0.15 and 0.20 s: the bucket never refills
```

**Root cause, layer 1.** `earned = int(...)` truncates, and `_last_refill = now` is assigned even when nothing
was credited, so the remainder is gone for good. Credit exactly what was earned:

```diff
-        earned = int((now - self._last_refill) * self.refill_per_sec)
+        earned = (now - self._last_refill) * self.refill_per_sec
```

The script now grants at 0.10 s and 0.20 s and the suite says `FAILED (failures=13, errors=8)`. Note
`next_token_in=0.049999999999999975` at t=0.15 s: the arithmetic is not exact either, a hint of layer 2.

**Layer 2.** `test_waiting_the_advertised_time_always_yields_a_token` is *still* red. With only layer 1, a bucket
of `capacity=4, refill_per_sec=0.7` emptied with `try_acquire(4)` advertises `time_until_available(3)` =
`4.285714285714286` s; after the clock advances by exactly that, `time_until_available(3)` still returns
`6.344131569286609e-16` and `try_acquire(3)` is `False`. `wait * rate` is not exactly the missing token count,
and the error grows with the clock value (the test uses start times up to 1,234,567.891 and several rates).
The fix is a slack plus one predicate that both public methods share:

```diff
+# A request that is less than a microsecond early counts as on time. Without this slack,
+# sleeping exactly ``time_until_available()`` can leave the bucket a rounding error short.
+_SLACK_SECONDS = 1e-6
@@
         now = self._clock.now()
-        earned = (now - self._last_refill) * self.refill_per_sec
-        self._tokens = min(self.capacity, self._tokens + earned)
-        self._last_refill = now
+        if now > self._last_refill:
+            earned = (now - self._last_refill) * self.refill_per_sec
+            self._tokens = min(self.capacity, self._tokens + earned)
+            self._last_refill = now
+
+    def _wait_for(self, n: int) -> float:
+        wait = (n - self._tokens) / self.refill_per_sec
+        return wait if wait > _SLACK_SECONDS else 0.0
```

`try_acquire` and `time_until_available` now both ask `_wait_for(n)` (`if self._wait_for(n) > 0.0: return
False` and `return self._wait_for(n)`); `try_acquire` subtracts with `max(0.0, self._tokens - n)`.

- **One predicate, one tolerance.** With two, a 6e-16 s wait would be "zero" for one method and "not zero" for
  the other: a useless sleep, or a bogus `RateLimitExceeded` under `max_wait=0`. 1e-6 s is far above double
  noise at these clock values (about 2.3e-10 near 1.2e6) and invisible at these rates; exact alternatives are
  integer ticks or `Fraction`. The guard `if now > self._last_refill` keeps a clock that stands still or steps
  back from rewinding `_last_refill`.

Result: `FAILED (failures=12, errors=8)`. **Lesson.** Never truncate `rate x time`, and test "sleep what you
were told" over many random start times and rates: one hand-picked case passes after layer 1 and hides layer 2.

### Bug 2 — one attempt short

**Symptom.** `3 != 4 : max_retries=3 means 1 attempt + 3 retries` and, for `max_retries=0`,
`unexpectedly None : call_with_retry returned None`. **Hypothesis.** The loop counts attempts where the
contract counts retries; with `range(0)` the body never runs, so `outcome` keeps its initial `None`.
**Fix:**

```diff
-    for attempt in range(policy.max_retries):
+    for attempt in range(policy.max_retries + 1):
```

Result: `FAILED (failures=10, errors=8)`. The fix also *unmasked* a Part 3 test: `test_seeded_jitter...` first
failed with `2 != 3 : ... got [1.0, 2.0]` (too few attempts to see anything) and now fails with its real
complaint, `1.0 != 0.4523795535098186 within 6 places ... sleeps with seed 11: position=0` (no jitter yet).
**Lesson.** `max_retries` versus attempts is a classic off-by-one: always test the zero case.

### Bug 3 — every 4xx is "transient"

**Symptom.** `status=400: got 200 after 2 call(s)` and `wrongly classified statuses (first 8): [400, 401, 402,
403, 404, 405, 406, 407]`. **Hypothesis.** The predicate is a threshold where the contract is a list: waiting
does not fix a 404, and re-sending a rejected `POST` can repeat a side effect. **Fix** (an allow-list):

```diff
+RETRYABLE_STATUSES = frozenset({429, 500, 502, 503, 504})
@@
-    return isinstance(outcome, Response) and outcome.status >= 400
+    return isinstance(outcome, Response) and outcome.status in RETRYABLE_STATUSES
```

Result: `FAILED (failures=8, errors=8)`: only the 3 `Retry-After` tests, the 5 Part 3 tests and the 8
`TypeError`s are left. **Why this order.** The limiter is the foundation: with only the refill fix reverted in
the finished solution, `test_a_retry_goes_through_the_endpoint_limit_again` fails with `1.5 != 1.0 within 6
places (0.5 difference) : call times: position=1`. It looks like a client bug; the limiter is the culprit.

## Part 2 — Features (~25 min)

### 2a. Honour `Retry-After`

**Requirements, in my words.** After a 429 or 503 the server says when to come back. Wait that long instead of
the exponential delay for that one retry, but never longer than `max_delay`. **Decisions and edge cases:**

- Only 429 and 503 (`RETRY_AFTER_STATUSES = frozenset({429, 503})`); on a 500, a 504 or a transport error the
  header is ignored. Seconds only (`"3"`, `"2.5"`): `"soon"`, `"-5"`, `"nan"`, `"inf"` and `""` fall back to
  the backoff, so a bad header never crashes or stalls the client.
- `"0"` is valid and means "retry now": test `is not None`, never truthiness.
- The value replaces the delay (the attempt counter still advances, so the backoff continues from the next
  retry) and is not jittered: the server named an exact time.

Two new functions in `retry.py`:

```python
def retry_after_seconds(response: Response) -> Optional[float]:
    """Delay requested by a ``Retry-After`` header in seconds; None if absent or unusable."""
    raw = response.header("Retry-After")
    if raw is None:
        return None
    try:
        seconds = float(raw)
    except ValueError:
        return None
    return seconds if math.isfinite(seconds) and seconds >= 0 else None


def _delay_before_retry(policy: RetryPolicy, attempt: int, outcome: object) -> float:
    if isinstance(outcome, Response) and outcome.status in RETRY_AFTER_STATUSES:
        requested = retry_after_seconds(outcome)
        if requested is not None:
            return min(requested, policy.max_delay)
    return policy.backoff(attempt)
```

In the loop, `clock.sleep(policy.backoff(attempt - 1))` becomes
`clock.sleep(_delay_before_retry(policy, attempt - 1, outcome))`; O(1) per retry.
Result: `FAILED (failures=5, errors=8)`.

**A test I would add**, because all 46 shipped tests also pass with `if requested:` in place of
`if requested is not None:` (which turns `"0"` into a 0.5 s backoff):

```python
def test_retry_after_zero_means_retry_now(self):
    clock = FakeClock()
    script = [Response(429, headers={"Retry-After": "0"}), Response(200)]
    transport = FakeTransport(clock, script)
    call_with_retry(lambda: transport.send("GET", "/x"), RetryPolicy(), clock)
    self.assertEqual(clock.sleeps, [0.0])
```

It passes on the solution and fails on the `if requested:` variant with `AssertionError: Lists differ:
[0.5] != [0.0]`.

### 2b. Per-endpoint limits

**Requirements, in my words.** Each `"METHOD route"` gets its own budget. Every attempt, retries included,
needs a global token (when a global limiter is set) and an endpoint token. An empty budget waits on the clock;
a wait longer than `max_wait` raises `RateLimitExceeded` and spends nothing. **Decisions:**

- **Key by template, not by path** (`f"{method} {route}"`): `/users/1` and `/users/2` share a budget.
- **Throttle inside the retry loop**, in the closure that `call_with_retry` repeats: a throttle in front of
  `call_with_retry` is paid once and the retries run unthrottled.
- **Check, then take.** `_time_until_ready` takes the larger wait of the two limiters without spending
  anything; only at 0 does `_take_tokens` spend, so a rejected request spends no token of either limiter and
  `max_wait` is judged before any sleep.
- `max_wait` is per attempt (`None` waits as long as it takes); `default_limit` gives each unlisted endpoint
  its *own* bucket; no default means no throttling.

```python
        def attempt() -> Response:
            self._throttle(key)
            return self._transport.send(method, path, json=json, headers=headers)

        return call_with_retry(attempt, self._policy, self._clock)

    def _throttle(self, key: str) -> None:
        waited = 0.0
        while True:
            wait = self._time_until_ready(key)
            if wait > 0.0:
                if self._max_wait is not None and waited + wait > self._max_wait:
                    raise RateLimitExceeded(wait)
                self._clock.sleep(wait)
                waited += wait
            elif self._take_tokens(key):
                return
```

**Complexity.** O(1) per attempt, and one sleep without contention (the wait is exact; the loop re-checks
after sleeping because another thread may have taken the token). **Known caveat:** under threads the global
token can be taken and the endpoint token then lost to a race. That over-throttles and never under-throttles;
a refund, or one lock around both, fixes it. Say so rather than hide it. **Tests I would add:** a wait exactly
equal to `max_wait` is accepted (`>`, not `>=`; a `>=` variant raises `RateLimitExceeded` on it), and the
thread test under Part 3. `__init__` gains the keyword-only `limits`, `default_limit` and `max_wait` and
builds `self._buckets = BucketRegistry(clock, limits=limits, default_limit=default_limit)`.
Result: `FAILED (failures=5)`: only the five Part 3 tests are left.

## Part 3 — Hardening and the memory optimization (~15 min)

**Jitter.** `jitter=True` draws the delay uniformly from `[0, capped backoff]`, from `policy.rng` only:

```diff
-        return min(self.max_delay, self.base_delay * 2 ** attempt)
+        ceiling = min(self.max_delay, self.base_delay * 2 ** attempt)
+        return self.rng.uniform(0.0, ceiling) if self.jitter else ceiling
```

Draw *after* the cap: jittering the uncapped value and capping afterwards piles draws up at exactly
`max_delay` (that variant fails with `attempt=4: 22/100 delays are below 4.0`, where an even spread needs
about 50). Never call the global `random`. Result: `FAILED (failures=3)`.

**Validation.** `_check_request` runs first in `try_acquire` and `time_until_available`; `not 0 < n <= capacity`
also rejects NaN. On the build before this step, `try_acquire(6)` on a capacity of 5 (refill 1/s) advertises
`wait=1.0` forever, so a `_throttle`-shaped loop spins until the guard of `FakeClock(max_sleeps=5)` fires
(`RuntimeError: FakeClock: more than 5 sleeps (runaway wait loop?)`), and `try_acquire(-5)` returns `True` and
mints tokens (a drained bucket then grants `try_acquire(5)`). Result: `FAILED (failures=1)`, the memory test.

### The optimization: bounded memory

**Why the baseline fails, measured.** In a copy of the finished solution I switched off its three Part 3
features: the `_sweep` call, the body of `_check_request` (`if False:`) and the jitter (`return ceiling`). That
is the "correct but naive" Part 2 solution: `Ran 46 tests in 0.275s`, `FAILED (failures=5)` (both validation
tests, both jitter tests and the memory test), and the memory test says

```text
AssertionError: 50000 not less than 5000 : 50000 buckets kept for keys last seen minutes ago
```

Run as a script that prints instead of asserting, the test's loop (50,000 one-off keys, 10 new keys per
simulated second, `idle_ttl=60`) ends with `buckets alive at the end: 50000 peak: 50000` for the baseline and
`buckets alive at the end: 747 peak: 1203` for the solution.

**The insight.** A bucket that has been full for a while is indistinguishable from a brand-new one, because a
new bucket starts full. Forgetting it can never give a key more tokens than it was owed, so `idle_ttl` is a
memory knob, not a correctness knob. The rule is *full for more than `idle_ttl`*, not *unused for `idle_ttl`*:
a key that drained its bucket 60 s ago is still short of tokens, and deleting it would hand it a fresh full
bucket (`full_for` returning `max(0.0, now - self._last_refill)` does exactly that and fails
`test_forgetting_idle_keys_never_hands_out_extra_tokens` with `True is not false : 6 tokens were earned in 60
s, not 7+`). When to sweep matters as much: lazily, at most once per `idle_ttl`, never on every call.

```python
    def full_for(self, now: float) -> float:
        """Seconds the bucket has been full as of ``now``; a full bucket equals a new one."""
        with self._lock:
            full_since = self._last_refill + (self.capacity - self._tokens) / self.refill_per_sec
            return max(0.0, now - full_since)
```

```diff
         self._buckets: Dict[str, TokenBucket] = {}
+        self._next_sweep = clock.now() + idle_ttl
+        self._lock = threading.Lock()
@@
     def _bucket(self, key: str) -> Optional[TokenBucket]:
+        now = self._clock.now()
+        if now >= self._next_sweep:
+            self._sweep(now)
         bucket = self._buckets.get(key)
@@
+    def _sweep(self, now: float) -> None:
+        stale = [k for k, bucket in self._buckets.items() if bucket.full_for(now) > self._idle_ttl]
+        for key in stale:
+            del self._buckets[key]
+        self._next_sweep = now + self._idle_ttl
```

**Complexity.** `try_acquire` is O(1) amortised: a sweep is O(buckets) but runs at most once per `idle_ttl` (the
call that triggers it is a latency spike worth mentioning), and a bucket is forgotten at most one sweep
interval after it turns stale. Memory is about the keys seen in the last 2 x `idle_ttl`: 10 new keys/s x 60 s
= 600 per window, so a peak of about 1,200 (measured 1,203). At scale: an expiry heap or an `OrderedDict` for
incremental eviction, sharded locks.

**How the tests check it.** `test_memory_stays_bounded_with_many_one_off_keys` asserts `peak < 5_000` (a 4x
margin over the reference) with no wall-clock assertion, so it cannot flake;
`test_forgetting_idle_keys_never_hands_out_extra_tokens` guards the lossless invariant and is green from the
start. Neither sees a per-call sweep: with `_sweep(now)` at the top of every `_bucket` call all 46 tests pass,
but the memory test takes `Ran 1 test in 34.972s` instead of `0.336s` (an earlier run: 15.570s against 0.251s;
the times move with machine load, the 50 to 100x ratio does not). Catch it with the complexity argument, or
by timing the test on its own:

```powershell
python -m unittest discover -s tests -k test_memory_stays_bounded
```

**Threads.** `TokenBucket` and `BucketRegistry` each own a `threading.Lock` (the `with self._lock:` wrappers
are not shown above); refill, compare and subtract are one critical section. Lock order is registry then
bucket, a bucket never calls back, and the client sleeps outside every lock. The shipped suite has no thread
test (a flaky test is worse than none), but the race is reproducible with my own: 8 threads loop
`while bucket.try_acquire(): taken += 1` on `TokenBucket(capacity=20_000, refill_per_sec=1, clock=FakeClock())`
under `sys.setswitchinterval(1e-6)`, and the grants must add up to exactly 20,000, because the clock never
moves. In 10 runs each, the starter granted roughly 46,000 to 56,000 tokens every time (2.3 to 2.8 times the capacity; the exact figures vary per machine) and the solution passed all 10.
Evidence, not proof.

## Using the AI assistant on this problem

The assistant is fast at mechanical work and weak at deciding what the code should *mean*. Decide the
contract yourself, then delegate typing and second opinions; reviewers read your prompts next to your code.

| Step | Delegate | Do yourself |
|---|---|---|
| Orientation, triage | summarise a module; sort pasted failure messages into groups | read `helpers.py` and one failing test in full; choose the groups, the order, what to park |
| Bug 1 | write the fake-clock repro script | run it, read the numbers, pick the fix, hunt for a second layer |
| Bugs 2 and 3 | the one-line change, once you named the cause | match it to the test message; check no green test flipped |
| Part 2 | edge-case lists; one function against a contract you stated | decide key, throttle placement, what a rejection spends; review the diff |
| Part 3 | sweep boilerplate, once you stated the invariant | state the invariant and the sweep frequency; do the complexity argument |
| Tests, review | tests aimed at a named wrong implementation; a checklist pass | choose the wrong implementation and run it; accept or reject every line, and say why |

**Prompts, bad versus better.**

```text
BAD     fix the failing tests
BETTER  23 tests fail in httpkit (grouped messages below). Do NOT edit code: which groups are bugs in
        existing code, which are missing features, and which function would you open first? [paste]

BAD     the rate limiter is broken, why?
BETTER  test_polling_faster_than_the_refill_interval_still_gets_a_token fails: no token after 500 ms of
        polling every 50 ms at 10/s. Write a 10-line FakeClock script that prints try_acquire() and
        time_until_available() after each 50 ms step. Do not change ratelimit.py.

BAD     add per-endpoint rate limiting to HttpClient
BETTER  Before any code: limits are keyed by "METHOD route-template". Where must the throttle sit so retries
        are throttled too? What is spent if the global limiter has a token but the endpoint bucket is empty?
        What should max_wait=0 do? Bullets only; I decide first.

BAD     make the bucket registry not leak memory
BETTER  BucketRegistry keeps one TokenBucket per key forever. When is deleting a bucket indistinguishable
        from keeping it? Propose TokenBucket.full_for(now) and a sweep at most once per idle_ttl; diff
        only, I will check that deleting never yields extra tokens.

BAD     write more tests
BETTER  Here is my Retry-After code. Write a test that passes on it and fails on `if requested:` (instead
        of `is not None`), using FakeClock and FakeTransport from tests/helpers.py; no sleeping.
```

**AI traps.** Each was produced by applying the mistake to the finished solution and running the suite.

| Trap | How it shows up | How to catch it |
|---|---|---|
| `round()` or `int()` in `_refill` ("whole tokens only") | `round`: 3 red, e.g. `call times: position=1`, `granted 5 requests in 100s` | ask "what happens to 0.4 of a token?"; repro with the 50 ms poll |
| `Retry-After` handled loosely: uncapped, on every status, or added on top of the backoff | 1, 1 and 3 red: `120.0 != 10.0`, `9.0 != 0.5`, `4.5 != 4.0` | tick the contract: replaces, capped, only 429 and 503 |
| `time.sleep(wait)` in the client | 4 red: `time.sleep(0.25) called: wait through the injected Clock instead` | grep `time\.` in `httpkit/`; only the `Clock` may wait |
| Swallowing the last error (`return Response(599)` when retries run out) | 3 red: `TransportError not raised` | read the exhausted path: what does the caller see? |
| Throttling once, before `call_with_retry` | 2 red: `the retry did not go through the limiter` | where is `_throttle` relative to the loop? every attempt pays |
| Sweeping on every call | all 46 green; the memory test takes 15 to 35 s instead of 0.3 s | complexity argument; time the test with `-k` |
| Green-suite traps: `rng: random.Random = random.Random()` as a dataclass default (one shared instance), `if requested:` | all 46 green | review mutable defaults; add the `Retry-After: 0` test |

**If the assistant is weak, chat-only or refuses to point at the bug,** nothing above needs it. The failure
message is your pointer (`3 != 4 : max_retries=3 means ...`), a ten-line fake-clock script is your debugger
(`print(bucket._tokens, bucket._last_refill)` after each `clock.advance`), and the progress line of dots, `F`
and `E` is your meter. Ask it only for what even a restricted assistant does well (explaining a traceback,
listing edge cases for you to judge); if it writes the whole fix unasked, ask for a diff and review it like a PR.

## What to say out loud

1. "I'll read `models.py`, `clock.py` and the test helpers first, then run the suite once before I touch
   anything: 46 tests, 23 red, and eight of those are one `TypeError`, a missing feature I'll park."
2. "My hypothesis: polling every 50 ms at 10/s earns half a token per poll, and `int()` plus the unconditional
   `_last_refill = now` throws it away. I'll confirm with a ten-line fake-clock script first."
3. "My plan: limiter, attempts, classification, then `Retry-After`, per-endpoint limits, hardening. The
   assistant gets the repro script and edge-case lists; I make the design decisions."
4. "For every AI diff I check three things: did it touch only what I asked, is there any `time.` or global
   `random` in library code, and does the suite still mean what I think it means?"
5. "After each fix I run the whole suite: `failures=15, errors=8` became 13, 12, 10, 8, so I know what each
   change moved. The jitter message changing after the attempts fix is a mask coming off."
6. "The assistant suggested sweeping the registry on every call. It is correct but O(n) per request and 50 to
   100 times slower on the memory test, and the suite would not notice. I sweep once per `idle_ttl`."
7. "`try_acquire` is O(1), registry calls are amortised O(1), memory is the keys of the last two TTLs. With more
   time: a thread race test, `Retry-After` as an HTTP date, a retry budget, idempotency keys for POSTs."

## Likely follow-ups from the interviewer

- **Why a token bucket, not a fixed or sliding window?** Two numbers of state per key; bursts are bounded by
  `capacity`, the long-run rate by `refill_per_sec`. A fixed window allows a double burst at its boundary; a
  sliding-window log is exact but costs memory per request.
- **Why monotonic time?** Wall clocks jump (NTP, DST) and would mint or destroy tokens; `SystemClock` uses
  `time.monotonic()` and `_refill` ignores a reading that is not later than `_last_refill`.
- **When may you retry a POST, and what would an idempotency key change?** When it is idempotent, never
  reached the server, or carries a key the server dedupes on. Here every method is retried on `TransportError`,
  as specified; I would flag it and make it a per-call choice.
- **How do you test thread-safety without flaky tests, and what changes across processes?** Keep the required
  suite deterministic and add the switch-interval race test as an extra. Across processes the state moves to a
  shared store, e.g. Redis with a Lua script that refills and takes atomically on the store's clock; decide
  fail-open or fail-closed for when it is down.
- **What if `Retry-After` is an HTTP date?** Parse it with `email.utils.parsedate_to_datetime` and subtract the
  response's own `Date` header, not the local clock, so skew cancels out.
- **How do you stop retries from piling onto an outage?** Full jitter, so clients that failed together do not
  retry together, plus a retry budget (retries capped at a fraction of recent requests) or a circuit breaker.
  Capping `Retry-After` at `max_delay` also stops a hostile server from parking a worker for a day.
- **How would you size `idle_ttl`, and what tells you the registry leaks?** Eviction is lossless, so it is only
  a memory knob: peak buckets are about new keys per second x 2 x `idle_ttl`. Export `len(registry)` and the
  number evicted per sweep: a healthy series is a flat sawtooth, a leak is a climbing line.

## Self-check rubric

| Area | What good looks like | Done |
|---|---|---|
| Problem solving | Grouped the 23 failures by cause (8 identical `TypeError`s = a missing feature), fixed in dependency order, can say what each fix unmasked | [ ] |
| Code quality | Small diffs; one shared slack predicate; no `int()` or `round()` on rate x time; no real sleep or global random in `httpkit/`; public API unchanged, new arguments keyword-only | [ ] |
| Verification | Ran the whole suite after every change and the counts moved as predicted; added a test (`Retry-After: 0`) and checked it against a wrong implementation; timed the memory test on its own | [ ] |
| Communication | Stated the hypothesis before running; named the trade-offs (slack vs integers, lossless eviction vs last-used) | [ ] |
| AI collaboration | Prompts carried the failing message and asked design questions before code; read every diff and rejected or corrected at least one suggestion | [ ] |

## Reference solution map

| File in `solution/` | What changed compared with `starter/` |
|---|---|
| `httpkit/ratelimit.py` | exact refill plus the `now > _last_refill` guard; `_wait_for` with the 1e-6 s slack; `_check_request` validation; locks; `full_for` and the lazy `_sweep` in `BucketRegistry` (`idle_ttl` validated) |
| `httpkit/retry.py` | `range(max_retries + 1)`; status allow-list; `retry_after_seconds` and `_delay_before_retry`; jitter in `backoff` |
| `httpkit/client.py` | keyword-only `limits`, `default_limit`, `max_wait`; key `"METHOD route"`; `_throttle`, `_time_until_ready`, `_take_tokens` inside the retry loop |
| `httpkit/models.py`, `clock.py`, `__init__.py`, `tests/` | identical to the starter |
