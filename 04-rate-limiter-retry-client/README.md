# 04 · Rate Limiter & Retry Client

> **Modeled on:** CodeSignal / Codility AI-assisted assessments (embedded assistant, every prompt is
> recorded for the reviewer) · **Language:** Python 3.9+ · **Difficulty:** Medium ·
> **Time box:** 60 min · **Skills:** time and unit math, floating point, fake clocks, backoff and
> jitter, state invariants, defensive API design

## Scenario

`httpkit` is the small internal library our services use to call partner APIs politely: it spaces
outgoing requests with a token-bucket rate limiter and retries transient failures with exponential
backoff. Partners complain about bursts and ignored `Retry-After` headers, and some of our own
callers report that they "never get through". You inherit the package with a partly red test suite.
Repair it, add per-endpoint limits and `Retry-After` support, then harden it for production.

## The repo you are given

```
starter/
├── httpkit/
│   ├── __init__.py        # public exports
│   ├── models.py          # DATA MODEL: Response, TransportError, Limit, RateLimitExceeded
│   ├── clock.py           # Clock protocol, SystemClock, FakeClock (sleep() advances it instantly)
│   ├── ratelimit.py       # LOGIC: TokenBucket, BucketRegistry (one lazily created bucket per key)
│   ├── retry.py           # LOGIC: RetryPolicy, is_retryable, call_with_retry
│   └── client.py          # LOGIC: HttpClient (request / get / post), Transport protocol
└── tests/                 # no __init__.py; run from starter/
    ├── helpers.py         # FakeTransport: scripted responses and errors, records calls and times
    ├── test_ratelimit.py  # TokenBucket
    ├── test_retry.py      # retry loop and Retry-After
    ├── test_client.py     # HttpClient with the global limiter
    ├── test_per_endpoint.py   # per-endpoint limits
    └── test_hardening.py  # jitter, bounded memory, argument validation
```

About 330 lines of library code. All time goes through the injected `Clock` and all randomness
through an injected `random.Random`, so the tests are instant and deterministic.

## Set up and run the tests

There is nothing to install (standard library only). From `starter\` in PowerShell:

```powershell
cd starter
python -m unittest discover -s tests -v          # whole suite
python -m unittest discover -s tests -k polling  # only tests whose name contains "polling"
```

If `python` is not on your PATH use `python3`, `py -3` or `uv run python ...`. You start with
**46 tests, 23 failing** (`FAILED (failures=15, errors=8)`).

## Your task

### Part 1: Fix what is broken (~15 min)

Three behaviours are wrong. The red tests in `test_ratelimit.py` and `test_retry.py` describe them;
every test that is green now must stay green.

1. **The limiter's timing.** A caller that polls a bucket every 50 ms at 10 tokens/s never gets a
   token, and `time_until_available(n)` does not always tell the truth: after sleeping exactly that
   long on the fake clock, `try_acquire(n)` must succeed. A bucket earns `refill_per_sec` tokens for
   every second that passes, however the calls are spaced.
2. **The number of attempts.** `max_retries=3` means one initial attempt plus up to three retries;
   `max_retries=0` means exactly one attempt and still returns that response.
3. **What counts as transient.** Retry only `TransportError` and the statuses 429, 500, 502, 503 and
   504. Every other response (200, 301, 400, 404, 501, ...) is final and is returned as it is.

### Part 2: Add features (~25 min)

**2a. Honour `Retry-After`.** When a 429 or 503 carries a `Retry-After` header, the next retry waits
that long instead of the exponential delay:

- the value is a number of seconds as a string, integer or float (`"3"`, `"2.5"`); the header name
  is case-insensitive (`Response.header(name)` handles that);
- the wait is capped at `policy.max_delay` and counts as one retry (the backoff goes on from the
  next retry);
- an unusable value (`"soon"`, `"-5"`, `"nan"`, `"inf"`, `""`) falls back to the normal backoff; on
  any other status the header is ignored.

**2b. Per-endpoint limits.** `HttpClient` gets three new keyword-only arguments:

```python
client = HttpClient(
    transport, clock,
    limiter=TokenBucket(capacity=50, refill_per_sec=50, clock=clock),   # global, as before
    limits={"GET /search": Limit(5, per=1.0), "POST /orders": Limit(1, per=2.0)},
    default_limit=Limit(20, per=1.0),
    max_wait=2.0,
)
client.get("/users/{id}", id=7)   # budget "GET /users/{id}", the path that is sent is "/users/7"
```

- A request's budget is looked up by `"METHOD route"`, where `route` is the template the caller
  passes, so `/users/1` and `/users/2` share one budget. A key missing from `limits` gets its
  **own** bucket of size `default_limit`; with no default it is not throttled at all.
- `Limit(capacity, per)` means `capacity` requests per `per` seconds (and bursts up to `capacity`).
  `BucketRegistry` already hands out one bucket per key.
- Every attempt, retries included, needs a token from the global limiter (if any) **and** from its
  endpoint bucket.
- An empty budget makes the call wait on the injected clock until a token is due. If that wait would
  exceed `max_wait` seconds, raise `RateLimitExceeded(retry_after)` instead: nothing is sent or
  slept and no token of either limiter is spent. `max_wait=None` (default) waits as long as needed.
- Example: with `limits={"GET /search": Limit(5, per=1.0)}` and `max_wait=0`, the sixth call in the
  same instant raises `RateLimitExceeded` whose `retry_after` is about 0.2.

### Part 3: Harden it (~15 min)

- **Full jitter.** With `policy.jitter=True` each retry delay is drawn uniformly from
  `[0, backoff(attempt)]` (the capped exponential value), using `policy.rng` only: a seeded `rng`
  must give a reproducible sequence. With `jitter=False` nothing changes.
- **Bounded memory.** A service that keys buckets by user id creates one bucket per user and never
  forgets one. `BucketRegistry(..., idle_ttl=300.0)` already takes an `idle_ttl` argument. Make
  memory bounded, without ever giving a returning key more tokens than it is owed (a test pushes
  50,000 one-off keys through simulated time), and without O(n) work on every call.
- **Defensive acquire.** `try_acquire(n)` and `time_until_available(n)` raise `ValueError` for
  `n <= 0` and for `n` larger than the capacity; a refused request takes nothing.
- **Threads.** Services call the limiter from many threads: make its shared state safe. The suite
  has no deterministic race test, so be ready to explain how you would test it.

## Ground rules

- The AI assistant is allowed and expected, and every prompt is recorded. You own every line you
  keep: be ready to explain it without the assistant.
- Run the suite after every change. Never edit or delete existing tests; adding your own is fine.
- Keep the public API backward compatible: `TokenBucket(capacity, refill_per_sec, clock)` and
  `HttpClient(transport, clock, limiter=None, policy=None)` keep working.
- Library code reads the time and waits only through the injected `Clock`, and draws random numbers
  only from `policy.rng`. A real `time.sleep` fails the tests on purpose.
- Fix causes, not symptoms: special-casing a test input will not pass the whole suite.
- Standard library only; Python 3.9+ syntax (no `match`, no `X | Y` types at runtime).

## What the interviewer is watching

- **Problem solving.** You group failures by cause before editing, fix causes instead of symptoms,
  and can explain the order of your fixes (some failures hide others).
- **Verification.** You run the tests after every change, add a test of your own for each behaviour
  you build, and check AI output against the code and tests instead of trusting it.
- **Code quality.** Small, readable diffs that could be a PR; stable public API; no real sleeping
  or global randomness in library code.
- **Communication.** You say what you expect before you run something, state a plan before you
  prompt, and explain trade-offs (reviewers read the recorded prompts next to the code).
- **AI collaboration.** Prompts carry context (failing test, message, file) and ask for small
  pieces; you read the diff before accepting it and do not re-prompt for a one-line fix.
- **Judgment.** You ask about unclear requirements and defend choices (when is it safe to forget a
  bucket? what happens when `max_wait` is hit?).

## Stretch questions

1. `POST` is not idempotent. When is it safe to retry one, and what would an idempotency key change?
2. How would you test the thread-safety of `TokenBucket` and `BucketRegistry` without flaky tests?
   What changes when the limit must hold across several processes?
3. `Retry-After` may also be an HTTP date: how would you parse it, and what does clock skew do to it?
4. Retries multiply load during an outage. What are a retry budget and a circuit breaker?
5. How would you size `idle_ttl`, and which metrics would tell you the registry is leaking?

<details>
<summary>Hints (spoilers)</summary>

- Run the suite once and group the failures by error text before you read any code: eight tests fail
  with the same `TypeError`, which is a missing feature and not a bug. Split the rest into limiter
  timing, number of attempts and classification of statuses.
- For time-based code, compare what the code *says* with what it *does* on the fake clock: one
  ten-line script per symptom, and test "sleep exactly what you were told" on many random starting
  times and rates, not on one hand-picked case.
- Forgetting a bucket is only safe when it changes nothing: a bucket that would be full again by now
  is indistinguishable from a new one. Sweep lazily, once per `idle_ttl`, not on every call.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
