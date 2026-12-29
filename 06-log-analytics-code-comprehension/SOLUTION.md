# Solution & approach — Log Analytics (Code Comprehension)

> Spoilers. Try [README.md](README.md) first. Reference code: [./solution/](./solution/)
>
> Commands are written as `python`; all quoted output comes from real runs on Python 3.12.12 (the suite also passes on
> 3.9). Timings will differ on your machine.

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Read, no code yet (minutes 0 to 10).** Start at `cli.main` and follow one line of the log until it is in the table.
   Say every stop out loud, that also prepares your answers for Part 0. Run the 44 tests: 12 are red. Sort them into
   families: percentile, paths, windows, the check of the range, and two that are about speed.
2. **Fix one family at a time (10 to 30).** *Ask yourself: what does the docstring promise, and which line does not keep
   it?* Check each guess with one small call before you change anything. Red tests: 12, then 9 (percentile), 6 (paths),
   6 and 3 (windows), 2 (range).
3. **Look at the names when the number stands still.** After the first half of the window fix it stays at 6: three tests
   turn green and three others turn red, because the command line relied on the old mistake. That place has to change
   too.
4. **Make it fast (30 to 50).** The two tests that are left count work, not seconds. *Ask yourself: what is done again
   and again for the same data?* Every window reads all events, although it needs only a few of them. And the same list
   is sorted three times. So keep the events in order, jump to the right place with a binary search, and sort once. Red:
   0.
5. **Wrap up (50 to 60).** Say what it cost before and what it costs now. And say what a counter cannot see: a store
   that sorts everything again for each window passes all tests and is still slow.

## TL;DR
* **Percentile** (`stats.py:22-23`): `int(p / 100 * n)` floors a 0-based index. Nearest-rank is the 1-based rank
  `ceil(p / 100 * n)`, read as `sorted_values[rank - 1]`; compute the rank with `Decimal` so that `99.9` is exact.
* **Endpoint templates** (`normalize.py:23-24`): `count=1` replaces only the first UUID / numeric segment, so
  `/orders/1/items/2` becomes `/orders/:id/items/2` and every distinct second id becomes its own table row.
* **Window boundary** (`store.py:71`): `start <= ts <= end` contradicts the documented `[start, end)`, so an event on a
  boundary is counted by two windows. Fixing it exposes a hidden dependency: the CLI's default end (`last`,
  `cli.py:80`) has to become `last + 1`.
* **Range check** (`cli.py:84`): `end < start` lets `--to` equal `--from` (an empty range) through; it must be `<=`.
* **Optimization A** (`store.py:66`, `windows.py:29`): every `query` scans all N events and `iter_windows` calls it
  once per window, O(W × N). Keep the events ordered and answer a query with two `bisect_left` calls, O(log N + k).
* **Optimization B** (`stats.py:34-37`): each endpoint's latencies were sorted three times. Sort once and read the
  maximum off the end: 515,751 comparisons become 171,917 on the test data.
* **Order that works:** percentile, normalize, boundary (with its CLI knock-on), range check, then measure and
  optimize. Failing tests: 12 → 9 → 6 → 6 → 3 → 2 → 0.

## How the code fits together
```mermaid
flowchart LR
    Log[access log] --> Parser[parser]
    Parser --> Normalize[normalize]
    Normalize --> Event[models LogEvent]
    Event --> Store[store LogStore]
    Store --> Windows[windows iter_windows]
    Store --> Report[report top_slowest]
    Windows --> Stats[stats summarize]
    Report --> Stats
    Stats --> Tables[report tables]
```

`cli.main` wires it together: parse, build a `LogStore`, rank endpoints with `top_slowest` and, with `--window`,
tabulate `iter_windows`. `models.py` is the data; everything else is logic. Two facts tell you where bugs can hide:
endpoint cardinality is decided at parse time (`parse_line` → `endpoint_key`), so a bad template looks like a
reporting problem, and `LogStore.query` is the only reader of the stored events, so anything wrong or slow in it
shows up in every report.

## Step 0 — Orient before you touch anything (first 5–10 minutes)
Read from the outside in and let the tests say what *should* be true. Do this before you open the assistant: without
your own picture of the code you cannot judge what it tells you.

1. **Outside in.** `cli.main` (about 40 lines) calls every other module in order: it is the table of contents. Then
   `models.py`, the nouns: `LogEvent`, `EndpointStats`, `WindowSummary`, `ParseResult`. Ten modules, 530 lines in
   all, none over 100: this fits in your head.
2. **Follow one request.** `parse_line` → `endpoint_key` → `LogStore.append` → `query` → `summarize` →
   `render_table`. Say each hop out loud; the places you cannot explain are where you read closer.
3. **Tests are the spec, docstrings are the contract.** `python -m unittest discover -s tests -v` lists 44
   behaviors by name. The docstrings promise `[start, end)`, nearest-rank, ties broken by name.
4. **Search for the hot path instead of guessing.** Who calls the expensive things?

```text
PS> Select-String -Path logtool\*.py -Pattern 'sorted\(|\.query\(|_charge\(|\.sort\(' | ForEach-Object { "{0}:{1}: {2}" -f $_.Filename, $_.LineNumber, $_.Line.Trim() }
report.py:29: stats = summarize(store.query(start, end)).values()
report.py:31: rows.sort(key=lambda row: (-row.p95_ms, row.endpoint))
stats.py:34: p50_ms=percentile(sorted(latencies), 50),
stats.py:35: p95_ms=percentile(sorted(latencies), 95),
stats.py:36: p99_ms=percentile(sorted(latencies), 99),
store.py:43: def _charge(self, amount: int) -> None:
store.py:54: self._charge(len(self._events))
store.py:66: self._charge(len(self._events))
store.py:73: matches.sort(key=attrgetter("ts"))
windows.py:29: events = store.query(window_start, window_end)
```

   Already two suspects for Part 2: `windows.py:29` calls `query` once per window while `store.py:66` charges the
   whole store for each call, and `stats.py:34-36` sorts the same list three times.
5. **Run the suite, then group the failures by family, not by order.** Starting output, trimmed to the headline of
   each failure (tracebacks, the `(module.Class.test)` suffix and the tail of two long lines left out):

```text
$ python -m unittest discover -s tests
F......FF...........FF.FEFF....F......F..F..
ERROR: test_hundredth_percentile_is_the_maximum
IndexError: list index out of range
FAIL: test_a_range_that_ends_at_or_before_its_start_is_rejected
AssertionError: 0 != 2 : exit status when --to equals --from
FAIL: test_every_numeric_segment_is_replaced
AssertionError: '/orders/:id/items/2' != '/orders/:id/items/:id'
FAIL: test_every_uuid_segment_is_replaced
AssertionError: '/teams/:uuid/members/9b2c5d1e-7f3a-4c8d-8e21-0a1b2c3d4e5f' != '/teams/:uuid/members/:uuid'
FAIL: test_requests_that_differ_only_in_ids_share_a_row
AssertionError: 3 != 1 : expected one row for the three requests, got ['GET /orders/:id/items/5', ...
FAIL: test_a_day_of_one_minute_windows_stays_within_the_scan_budget
AssertionError: 1-minute windows over 100000 events: scanned 400000 events, budget is 300000
FAIL: test_top_slowest_stays_within_its_comparison_budget
AssertionError: top_slowest made 515751 latency comparisons for 20000 events; at most 301546 allowed
FAIL: test_matches_nearest_rank_for_many_sizes
AssertionError: p50 of the values 1..2: got 2.0, want 1
FAIL: test_median_of_an_even_number_of_values_is_the_lower_middle
AssertionError: 30.0 != 20.0
FAIL: test_end_instant_is_excluded
AssertionError: False is not true : query(10, 30) gave [10, 20, 30], expected [10, 20]
FAIL: test_an_event_on_a_window_boundary_is_counted_once
AssertionError: events at 59, 60 and 61 s gave window counts [2, 2], expected [1, 2]
FAIL: test_window_counts_add_up_to_the_number_of_events
AssertionError: 3054 != 3000 : total of the window counts
Ran 44 tests in 2.174s
FAILED (failures=11, errors=1)
```

The 12 red tests fall into five independent families (they live in different modules, so fix the cheapest and most
local first):

| Family | Red tests | What the messages say | First suspect |
|---|---|---|---|
| Percentile | 3 | median is 30.0 not 20.0; `IndexError` at p100; wrong rank for 2 values | `stats.percentile` |
| Endpoint templates | 3 | `/orders/:id/items/2` is not collapsed; 3 rows where 1 is expected | `normalize.normalize_path` |
| Window boundary | 3 | counts `[2, 2]` not `[1, 2]`; 3054 vs 3000; `query(10, 30)` returns 30 | the `ts` comparison in `store.query` |
| CLI range | 1 | exit status 0 instead of 2 when `--to` equals `--from` | validation in `cli.main` |
| Budgets (Part 2) | 2 | 400000 events scanned for 300000 allowed; 515751 comparisons for 301546 | `query` per window; `_stats_for` |

## Part 0 — Read and explain (model answers)
1. **Unit of latency.** Float milliseconds (`LogEvent.latency_ms`, `models.py:18`). A latency written as `2s` is
   multiplied by 1000 in `parse_line` (`parser.py:44-45`).
2. **Endpoint cardinality.** At parse time: `parse_line` stores `endpoint=endpoint_key(method, target)`
   (`parser.py:52`), and `normalize_path` (`normalize.py:13`) collapses ids and UUIDs. `LogEvent.path` keeps the raw
   target; everything downstream groups on `LogEvent.endpoint`.
3. **Malformed line.** `parse_lines` (`parser.py:59`) counts it in `skipped`, keeps the first 5 as samples
   (`MAX_SAMPLES`) and carries on. `cli.main` (`cli.py:65-71`) prints
   `warning: skipped N malformed line(s); first at line K: '<first 60 characters>'` to stderr and the exit code stays
   0. Only when no line is valid: `error: no valid log lines found`, exit 1. (Exit 2 is an unreadable file or a bad
   time or range.)
4. **Per-window function.** `iter_windows` calls `store.query(window_start, window_end)` once per window
   (`windows.py:29`), and `query` charges `len(self._events)` (`store.py:66`): one window costs O(N) however few
   events it holds, so a day of 1-minute windows costs 1,440 × N.
5. **Errors.** Only 5xx (`SERVER_ERROR_MIN_STATUS = 500`, `stats.py:9`; counted at `stats.py:28`); 4xx are client
   errors. `ERR%` is errors divided by the requests of that endpoint (`EndpointStats.error_rate`, `models.py:36`); in
   the window table it is errors divided by requests in the window, 0.0 for an empty one (`report.py:70`).
6. **Ties and `min_count`.** `rows.sort(key=lambda row: (-row.p95_ms, row.endpoint))` (`report.py:31`): highest p95
   first, ties by endpoint name ascending, so the output is deterministic. `min_count` drops endpoints with too few
   requests (a p95 over two samples is noise) before the list is cut to `n`.

**Bonus catch.** The docstrings of `query` (`start <= ts < end`), `iter_windows`, `WindowSummary` and `top_slowest`
(all `[start, end)`) and the `--to` help text ("range end, exclusive") say half-open, and exactly one line of code
disagrees. Five witnesses against one line: the docstrings are the contract, so the line is the bug.

## Part 1 — Debugging: four root causes behind ten failing tests
For every bug: **symptom → hypothesis → smallest experiment that confirms it → fix the root cause → re-run the whole
suite.** A throwaway probe beats a debugger for "is it really that line?". Save this as `probe.py` next to the
`logtool` folder and run `python probe.py`; it covers three of the four bugs (the fourth lives in the CLI):

```python
from logtool.models import LogEvent
from logtool.normalize import normalize_path
from logtool.stats import percentile
from logtool.store import LogStore
from logtool.windows import iter_windows


def event(ts):
    return LogEvent(ts, "GET", "/x", "GET /x", 200, 1.0, 1)


def show(label, value):
    print(f"{label:<27} -> {value}")


store = LogStore([event(59), event(60), event(61)])
show("median of 10, 20, 30, 40", percentile([10.0, 20.0, 30.0, 40.0], 50))
show("normalize_path(...)", normalize_path("/orders/1/items/2"))
show("query(0, 60) timestamps", [e.ts for e in store.query(0, 60)])
show("counts of 60 s windows", [w.count for w in iter_windows(store, 0, 120, 60)])
```

```text
$ python probe.py
median of 10, 20, 30, 40    -> 30.0
normalize_path(...)         -> /orders/:id/items/2
query(0, 60) timestamps     -> [59, 60]
counts of 60 s windows      -> [2, 2]
```

Each line is wrong in its own way, and with all fixes in the four values become `20.0`, `/orders/:id/items/:id`,
`[59]` and `[1, 2]`.

### Bug 1 — `percentile` is off by one (3 tests)
* **Symptom.** `30.0 != 20.0` for the median of `[10, 20, 30, 40]`, `IndexError` at p100, and
  `p50 of the values 1..2: got 2.0, want 1`.
* **Hypothesis.** One function, one line: `index = int(p / 100 * len(sorted_values))` (`stats.py:22`). Nearest-rank is
  the 1-based rank `ceil(p/100 * n)`, so the index is `rank - 1`. For a non-integer `x`, `int(x)` equals `ceil(x) - 1`,
  so the code is wrong only when `p/100 * n` is a whole number: the median of an even count, p95 of 100 values, p100
  (`int(1.0 * n)` is `n`, one past the end). Those are the round numbers people test with, so a casual check passes.
* **Confirm.** The first probe line prints `30.0`.
* **Fix.** Compute the rank, subtract one. The trap is how the ceiling is taken:

```python
def _nearest_rank(p: float, n: int) -> int:
    """Return ``ceil(p / 100 * n)``, the 1-based nearest rank, without float error.

    ``99.9 / 100 * 1000`` is ``999.0000000000001`` in floating point, so rounding
    it up would pick rank 1000 instead of 999. ``Decimal(str(p))`` reads ``p``
    the way it was written, and the arithmetic below is exact.
    """
    exact = Decimal(str(p)) * n / 100
    return int(exact.to_integral_value(rounding=ROUND_CEILING))
```

```diff
-    index = int(p / 100 * len(sorted_values))
-    return sorted_values[index]
+    return sorted_values[_nearest_rank(p, len(sorted_values)) - 1]
```

  The obvious one-liner `math.ceil(p / 100 * n) - 1` fails the many-sizes test, because float division is inexact:
  `99.9 / 100 * 1000` is `999.0000000000001`, so `ceil` answers 1000 instead of 999. Multiplying first
  (`math.ceil(p * n / 100) - 1`) repairs that case and passes all 44 tests, and is still wrong: `1.1 * 3000 / 100` is
  `33.00000000000001`, so `ceil` answers 34 where the exact rank is 33. Checked against exact `Fraction` arithmetic for
  p = 0.1, 0.2, ..., 99.9 and n = 1 to 3000 (2,997,000 pairs), divide-first picks the wrong rank 1,626 times and
  multiply-first 294 times. A green suite is a sample, not a proof: when rounding decides the answer, use exact
  arithmetic and say why.
* **Do not swap in a library.** `statistics.quantiles` interpolates (`quantiles([10.0, 20.0, 30.0, 40.0], n=100,
  method="inclusive")[49]` is `25.0`, not `20.0`) and refuses one-point data (`StatisticsError: must have at least two
  data points`), yet one-request endpoints are normal here. numpy's `percentile` interpolates by default too.
* **Lesson.** For rank formulas test `n = 1`, `p = 100` and inputs where `p/100 * n` is whole.

### Bug 2 — only the first id in a path is collapsed (3 tests)
* **Symptom.** `'/orders/:id/items/2' != '/orders/:id/items/:id'`, the same for UUIDs, and in the report `3 != 1`:
  three requests that differ only in ids got three rows.
* **Hypothesis.** The first id is replaced, the second is not, so look for whatever *limits* a replacement:
  `normalize.py:23-24` passes `count=1` to both `sub` calls. **Confirm:** probe line 2 prints `/orders/:id/items/2`.
* **Fix.** Drop `count=1`. The `(?=/|$)` look-ahead does not consume the slash, so neighbours like `/1/2` both match.

```diff
-    path = _UUID_SEGMENT.sub("/:uuid", path, count=1)
-    path = _NUMERIC_SEGMENT.sub("/:id", path, count=1)
+    path = _UUID_SEGMENT.sub("/:uuid", path)
+    path = _NUMERIC_SEGMENT.sub("/:id", path)
```
* **Lesson.** Grep for limiters: `count=1`, `replace(x, y, 1)`, `break`, `[0]`, `find` instead of `findall`. The blast
  radius matters too: this runs at parse time, so one bug multiplies the rows of every report (high-cardinality
  metrics are a real production problem).

### Bug 3 — the window boundary is inclusive at both ends (3 tests, plus a knock-on)
* **Symptom.** `query(10, 30) gave [10, 20, 30], expected [10, 20]`; events at 59, 60 and 61 s give window counts
  `[2, 2]`, expected `[1, 2]`; 3,000 events in 60 one-minute windows add up to `3054`, because 54 events sitting
  exactly on a boundary were counted twice.
* **Hypothesis.** The contract (docstrings, `--to` help) is `[start, end)`, but `store.py:71` says
  `start <= event.ts <= end`. **Confirm:** probe lines 3 and 4 print `[59, 60]` and `[2, 2]`.
* **Fix at the source, not at a caller.**

```diff
-            if start <= event.ts <= end and (wanted is None or event.method == wanted)
+            if start <= event.ts < end and (wanted is None or event.method == wanted)
```

  The tempting patch is in `iter_windows` (drop events with `ts >= window_end` after the query). It turns the two
  window tests green, so the count falls from 12 to 10 and it feels like progress, but `test_end_instant_is_excluded`,
  which calls `query` directly, stays red, and every other caller of `query` (`top_slowest`, the CLI) keeps the bug.
  Ask "who else calls this?" first; the grep in Step 0 already answered it.
* **Knock-on: run everything after every fix.** With `store.py` fixed, three CLI tests that were green turn red:

```text
FAIL: test_default_range_covers_the_whole_file
AssertionError: 2 != 3 : requests counted for GET /orders/:id
FAIL: test_malformed_lines_produce_a_warning_but_not_a_failure
AssertionError: False is not true : output starts with '(no requests in range)\n'
FAIL: test_prints_the_slowest_endpoints_first
AssertionError: False is not true : slowest row is 'GET /search      1   0.0  210.0  210.0  210.0  210.0'
```

  The tests are right; do not edit them. The CLI defaults the range end to the timestamp of the *last event*
  (`cli.py:80`), which only worked because the old comparison included `end`. Under `[start, end)` the final request
  falls outside every default report. Timestamps here are whole seconds, so the first instant after the last event
  is `last + 1`:

```diff
-        end = parse_iso(args.end) if args.end else last
+        end = parse_iso(args.end) if args.end else last + 1
```

  (With fractional timestamps the smallest step past `last` would be `math.nextafter(last, math.inf)`.)
* **Bonus catch: a log whose lines share one second.** The old default range was `[t, t]`. For a one-line log
  (`2026-03-14T09:26:53Z GET /health 200 5ms 10B`), `python -m logtool.cli one.log --window 60` makes the starter print
  the first table and then die with `ValueError: end must be after start` from `iter_windows` (Bug 4 let the empty
  range through); the solution prints the table, one window row `2026-03-14T09:26:53Z         1       0   0.0` and
  exits 0. No test covers this; it is on the list of tests to add in Part 2.

### Bug 4 — `--to` equal to `--from` is accepted (1 test)
* **Symptom.** `0 != 2 : exit status when --to equals --from`.
* **Root cause.** `cli.py:84` rejects only `end < start`, but `[T, T)` is an empty range and the callee already says so
  (`iter_windows` raises `end must be after start`). The guard at the edge must apply the same rule.

```diff
-    if end < start:
-        print("error: --to must not be before --from", file=sys.stderr)
+    if end <= start:
+        print("error: --to must be after --from", file=sys.stderr)
```
* **Lesson.** Every range has an "equal" case. Make validation agree with the function it protects, and test the
  equality. (The test checks only exit status 2; the wording is yours.)

### The order that works
Fix one family at a time and run the whole suite after each, so any *new* red test is blamed on the last change.
Last line of `python -m unittest discover -s tests` after each step (real runs, applied cumulatively):

| After | Last line | Newly red |
|---|---|---|
| nothing (starter) | `FAILED (failures=11, errors=1)` | n/a |
| Bug 1 percentile | `FAILED (failures=9)` | 0 |
| Bug 2 normalize | `FAILED (failures=6)` | 0 |
| Bug 3 `<` in `store.query` | `FAILED (failures=6)` | **3 CLI tests** |
| Bug 3 `last + 1` | `FAILED (failures=3)` | 0 |
| Bug 4 `<=` | `FAILED (failures=2)` | 0 |
| Part 2 (below) | `OK` | 0 |

The count stayed at 6 on the `<` row because three tests were fixed and three others broke: a flat number can hide
churn, so read the test *names*, not just the total. After Bug 4 exactly the two budget tests remain: the program is
correct but not yet fast enough.

## Part 2 — Optimization: correct is not yet fast enough

After Bug 4 two tests remain. Both are *work-budget* tests: they count what the code does instead of reading a clock,
so they fail identically on any machine. Real output of the naive baseline (the four fixes and nothing else),
tracebacks omitted:

```text
FAIL: test_a_day_of_one_minute_windows_stays_within_the_scan_budget (...)
AssertionError: 1-minute windows over 100000 events: scanned 400000 events, budget is 300000

FAIL: test_top_slowest_stays_within_its_comparison_budget (...)
AssertionError: top_slowest made 515751 latency comparisons for 20000 events; at most 301546 allowed

Ran 44 tests in 3.082s

FAILED (failures=2)
```

Each fails in about 2 s when run alone (`-k one_minute_windows`, `-k comparison_budget`), because the test builds
its own large input. Two failures, two causes; do not assume one fix cures both.

### Measure, then decide
A throw-away script (not in the repo) builds N events with the test helper, runs a day of windows and prints
`store.scanned`. The `scanned` columns are exact; the starter's run times were 0.34 s, 0.81 s and 1.60 s for the
60-second rows (noisy), the solution's 0.04 s, 0.06 s and 0.13 s.

| events | window | windows | before: `scanned` | after: `scanned` |
|---:|---:|---:|---:|---:|
| 2,500 | 3,600 s | 24 | 60,000 | 2,500 |
| 2,500 | 60 s | 1,440 | 3,600,000 | 2,500 |
| 5,000 | 60 s | 1,440 | 7,200,000 | 5,000 |
| 10,000 | 60 s | 1,440 | 14,400,000 | 10,000 |

Before, `scanned` is exactly windows × events: O(W·N). At the test's size that is 1,440 × 100,000 = 144 million events
examined, and the budget (3 × 100,000) stops it in the fourth window. Then ask the profiler where the *time* goes
(`cProfile`, 5,000 events, 60 s windows, five heaviest rows):

```text
         106937 function calls in 0.840 seconds
   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
     1440    0.710    0.000    0.714    0.000 store.py:58(query)
     4588    0.036    0.000    0.100    0.000 stats.py:26(_stats_for)
    13764    0.015    0.000    0.018    0.000 stats.py:12(percentile)
     1441    0.014    0.000    0.858    0.001 windows.py:13(iter_windows)
     1440    0.013    0.000    0.119    0.000 stats.py:41(summarize)
```

`query` holds 0.710 s of the 0.840 s. The next row, `_stats_for`, is where `sorted()` runs three times per endpoint:
that is the second test. The profile ranks the problems; the budgets say when to stop.

### Fix A — a range query that does not read everything
Keep the events ordered by time, binary-search both edges, return the slice between them. The store tracks whether
the order was ever broken and sorts lazily, once, so out-of-order arrival stays correct:

```python
    def append(self, event: LogEvent) -> None:
        if self._times and event.ts < self._times[-1]:
            self._ordered = False
        self._events.append(event)
        self._times.append(event.ts)

    def _ensure_ordered(self) -> None:
        if not self._ordered:
            self._events.sort(key=attrgetter("ts"))  # stable: ties keep arrival order
            self._times = [event.ts for event in self._events]
            self._ordered = True
```

```diff
-        self._charge(len(self._events))
-        wanted = method.upper() if method else None
-        matches = [
-            event
-            for event in self._events
-            if start <= event.ts < end and (wanted is None or event.method == wanted)
-        ]
-        matches.sort(key=attrgetter("ts"))
-        return matches
+        self._ensure_ordered()
+        low = bisect_left(self._times, start)
+        high = bisect_left(self._times, end)
+        if high <= low:
+            return []
+        self._charge(high - low)
+        matches = self._events[low:high]
+        if method:
+            wanted = method.upper()
+            matches = [event for event in matches if event.method == wanted]
+        return matches
```

* **`_times`** is a parallel list of plain floats, because `bisect` only gained a `key=` argument in Python 3.10 and
  this project supports 3.9.
* **`bisect_left` on both edges** is "first index with `ts >= start`" and "first index with `ts >= end`", which is
  exactly `[start, end)`. `bisect_right` for the end would bring Bug 3 back.
* **A stable sort** (`list.sort` is) keeps equal timestamps in arrival order, as the docstring promises, and
  `test_events_with_equal_timestamps_keep_the_order_they_were_added_in` guards it.
* **Charging `high - low`** keeps `scanned` honest: it is the events examined, now only those in range. `span()` reads
  the two ends in O(1) and charges nothing.
* **Complexity.** Before: O(W·N), plus a sort of every window's matches. After: one lazy O(N log N) sort (cheap when
  the input is nearly ordered), O(log N) per window, and O(N) in total for the slices because windows partition the
  range. The "after" column above is the measured effect.

### Fix B — sort once per endpoint
```diff
     latencies = [event.latency_ms for event in events]
+    ordered = sorted(latencies)
@@
-        p50_ms=percentile(sorted(latencies), 50),
-        p95_ms=percentile(sorted(latencies), 95),
-        p99_ms=percentile(sorted(latencies), 99),
-        max_ms=max(latencies),
+        p50_ms=percentile(ordered, 50),
+        p95_ms=percentile(ordered, 95),
+        p99_ms=percentile(ordered, 99),
+        max_ms=ordered[-1],
```

The test wraps latencies in a float subclass that counts `<` calls and allows 1.5 × Σ k·log2 k over the endpoint
groups (301,546 here). Measured: 515,751 comparisons before, 171,917 after, against 201,031 for the sum itself.
Result for the solution:

```text
$ python -m unittest discover -s tests
...
Ran 44 tests in 3.367s

OK
```

### Why counters, and what a counter cannot see
A counter is deterministic, a stopwatch is not (the full suite's wall time ranged from 1.9 s to 5.2 s across my runs on
one machine). But a counter only sees what it counts. A store that re-sorts *every query* passes the scan counter (it
examines the same events) and every test, yet the scale test body took tens of seconds (47 s, then 85 s on a busier
machine) against about 1.4 s for the solution. That is why the comparison test exists: it counts the work the scan
counter is blind to. Say out loud what your measure cannot see. Cheating the counter (`_charge(1)`, or deleting it) is
caught by three tests: the two accounting tests in `test_store.py` and the scale test's lower bound, "every event has
to be examined at least once".

### An accepted alternative, and its catch
Fix A can be skipped: bucket the events in a single pass inside `iter_windows` (one `query` call, so the scan budget is
met even with the original full-scan store):

```python
    count = math.ceil((end - start) / width_seconds)
    buckets = [[] for _ in range(count)]
    for event in store.query(start, end):
        buckets[int((event.ts - start) // width_seconds)].append(event)
    for index in range(count):
        window_start = start + index * width_seconds
        window_end = min(window_start + width_seconds, end)
        events = buckets[index]
```

I ran this on the naive baseline: the scan test passes, the comparison test stays red, and with Fix B all 44 pass
(`Ran 44 tests in 3.617s`, `OK`). It is not in `solution\`, and I would still choose the store change: it also makes
`top_slowest` and every CLI range cheap, and `(ts - start) // width` recomputes the edges, which can disagree with the
`start + index * width` edges the windows are defined by when the width is fractional (width 0.1: 995 of the 2,001
timestamps `k * 0.1` land in a different bucket than the edges say, for example 0.5 gives 4 against 5). `bisect`
compares against the very same edge values. The suite uses whole-second widths and cannot see this.

### Tests worth adding
* `--window 60` on a log whose lines share one second: the starter crashes (the Bug 3 bonus catch).
* A fractional rank: `percentile` over the values 1 to 3000 at `p=1.1` must return the 33rd value; the float formula
  `ceil(1.1 * 3000 / 100)` says 34.
* A path that mixes ids and a UUID: `/a/1/b/550e8400-e29b-41d4-a716-446655440000/c/2` must give `/a/:id/b/:uuid/c/:id`
  (checked on the solution).

## Using the AI assistant on this problem
Treat the assistant as a fast, confident colleague who has not run your tests and does not know your contract unless you
quote it. You own the hypothesis, the measure and the acceptance; it does the legwork.

| Step | Delegate (then verify) | Do yourself |
|---|---|---|
| Orient | Summarise `logtool/`, trace the CLI call path with file and line | Read the failing assertions; build the test → function map |
| Debug | Probe scripts; "list every caller of `query`" | Pick the first family; decide *where* each fix belongs |
| Contract | Draft the one-line change | Decide the contract (`[start, end)`) and who else it affects |
| Optimize | Propose two designs once you gave it the numbers | Measure first; choose the design and the "fast enough" bar |
| Tests | An oracle test you specified | What to assert and which edge cases matter |
| Review | A review against invariants you listed | Run the whole suite; explain every line you keep |

### Prompts: bad → good
```text
ORIENT
bad:  Explain this repo.
good: Read logtool/ (skip tests/). For "python -m logtool.cli access.log --window 60" list the functions called, in
      order, with file and line, and say where an endpoint name and a latency are produced. Ten lines, no advice.

A FAILING TEST
bad:  The tests fail, please fix them.
good: test_median_of_an_even_number_of_values_is_the_lower_middle fails with "30.0 != 20.0". The docstring of
      percentile() says nearest-rank. For which (n, p) is the current formula wrong? Give me a 3-line script that
      shows it, before you propose any change. Do not edit tests/.

THE CONTRACT
bad:  Fix the window counting bug.
good: store.query documents [start, end) but returns events with ts == end. List every caller of LogStore.query
      and say what changes for each if the upper bound becomes exclusive. Then make the one-line change in store.py
      only, and name the tests you expect to turn red because of it.

OPTIMIZE
bad:  Make iter_windows faster.
good: Measured: 10,000 events and 1,440 one-minute windows give store.scanned = 14,400,000, because query() scans
      every event for every window; at 100,000 events that is 144,000,000. Keep: [start, end), equal timestamps in
      arrival order, out-of-order append(), stdlib only, Python 3.9, public signatures. Propose two designs with
      their complexity and what each must preserve. No code yet.

REVIEW
bad:  Is this correct?
good: Review this diff only against four invariants: (1) ts == end is never returned; (2) equal timestamps keep
      insertion order; (3) scanned grows only by events inside the range; (4) a query after appending an older
      event is still right. For each, point at the line that guarantees it or write a failing example.

TESTS
bad:  Write tests for percentile.
good: Write one unittest that compares percentile() with an exact oracle: for p in (0.1, 1.1, 50, 99.9, 100) and n
      from 1 to 3000 the rank must be ceil(Fraction(str(p)) * n / 100). Fail with the first (p, n) that differs.
      No randomness, standard library only, under 20 lines.
```

### AI traps on this problem
* **A broad question gets a broad answer.** "What is wrong with this repo?" can send it to the busiest-looking file
  (the regex-and-units `parser.py`) or toward a rewrite, while the four bugs sit in `stats`, `normalize`, `store` and
  `cli`. Catch it: start from a failing test name and your Step 0 map.
* **A library swap for the percentile.** `statistics.quantiles` interpolates and raises on a single sample. My variant
  that replaced the body with it left 12 tests failing (wrong values, plus `StatisticsError` crashes for one-request
  endpoints). Catch it: the docstring says nearest-rank and that the result is always one of the input values.
* **"Just cache it."** `lru_cache` on `percentile` dies with `TypeError: unhashable type: 'list'`. On `query` it does
  type-check, but every window is a different key, so it never hits. Catch it: ask what complexity it removes.
* **Sorting inside every query.** Looks obviously correct, passes the scan counter and all 44 tests, takes tens of
  seconds. Catch it: time the scale test body, do not only read pass or fail.
* **Fixing the symptom where it shows.** Filtering `ts < window_end` inside `iter_windows` takes the suite from 12 to 10
  red and feels like progress. Catch it: "who else calls this?", and `test_end_instant_is_excluded` stays red.
* **Gaming the measure.** Charging 1 per query, or deleting `scanned`, makes the budget impossible to exceed, and it
  fails three tests (the two accounting tests and the scale test's own lower bound). Catch it: read any diff that
  touches the accounting code.
* **A float ceiling that "looks right".** `math.ceil(p / 100 * n) - 1` fails one test; the multiply-first spelling
  passes all 44 and is wrong for 294 of 2,997,000 (p, n) pairs. Catch it: the exact oracle from the TESTS prompt.
* **Editing tests to get green.** After the boundary fix three CLI tests go red, and an assistant can "repair" them by
  changing the expected numbers. Catch it: `tests\` must stay untouched. Here the tests were right and `cli.py:80`
  was stale.

### If the assistant is weak, slow or unavailable
* Use it only for legwork: grep patterns, probe scripts, mechanical edits *after* you chose the design. Everything in
  this walkthrough, including `probe.py`, needs no assistant.
* Paste the full assertion text, not your paraphrase; weaker models answer what is in front of them.
* Time-box each bug (about 10 minutes). After two failed attempts stop prompting, reason from the code, and say so out
  loud: "I'm going to read `store.query` myself."
* If it refuses to point at a bug (chat-only or restricted mode), the method does not change: the failing test name,
  the docstring and a probe script locate it.

## What to say out loud
* **Orientation:** "It's a pipeline: parse, normalise, store, stats, windows, report, and `cli.main` wires it together.
  There are 44 tests and 12 are red, so before I touch anything I'm grouping the red ones by family."
* **Hypothesis:** "The percentile is only wrong when p/100 times n is a whole number, which smells like an off-by-one in
  the rank. I'll confirm with a three-line probe before I edit."
* **Plan before prompting:** "I'll ask the assistant to list every caller of `query` and propose nothing yet; I decide
  where the fix belongs."
* **Reviewing AI output:** "This patch filters inside `iter_windows`, but `query` has other callers and a direct test.
  I'm rejecting it and fixing the contract in the store."
* **Verifying:** "I'm running the whole suite after every change. Three CLI tests just went red, so the CLI relied on
  the old inclusive end and its default range needs `last + 1`. The tests are right; I'm not touching them."
* **Measuring:** "Before optimising I'm looking at `store.scanned`: it is windows times events, and the profiler puts
  `query` first, so the fix belongs in the store."
* **Design and complexity:** "A sorted array and two `bisect_left` calls give `[start, end)`. That is one lazy sort plus
  O(log N) per window and O(N) in total, instead of O(W·N). A stable sort keeps ties in arrival order."
* **Second budget:** "The comparison budget is just sorting once per endpoint instead of three times."
* **Wrap-up:** "With more time I'd add the single-second log, a fractional-rank percentile test and a property test of
  the store against a brute-force filter, and I'd ask what happens when events arrive out of order all the time."

## Likely follow-ups from the interviewer
The first five are the Part 3 stretch questions.

1. **The file is 50 GB. What do you stream, what do you keep?** Stream: read and parse line by line and never hold the
   events. Keep: per window and endpoint a count, an error count and a mergeable latency summary, so memory is
   O(windows × endpoints). `LogStore` shrinks to an optional index; for ad-hoc range queries use time-sorted segments
   with a min/max timestamp each, so a query skips most of them.
2. **Events arrive out of order while queries are served.** Mine flips a flag and the next query pays one stable
   O(N log N) re-sort (cheap on nearly ordered data). If out-of-order inserts interleave with queries, that repeats:
   `bisect.insort` costs an O(N) shift per insert, per-minute buckets filled at ingest give O(1) inserts (queries
   slice the two edge buckets), and a sorted-container library is the heavy option. Very late data needs a policy
   (drop or re-aggregate).
3. **Why can't two windows' p99 be averaged?** A percentile is a position in the merged data. Window A has one request
   at 10 ms, window B has 999 at 500 ms: the p99s are 10 and 500, their average is 255, the p99 of the union is 500
   (checked with the solution's `percentile`). Merge raw values, or use mergeable sketches: fixed-bucket histograms
   (error is the bucket width), HDR histograms (bounded relative error) or t-digest (accurate at the tails). You give up
   exactness, and the answer is no longer one of the input values.
4. **How do you test a percentile without trusting your formula?** An independent oracle (exact `Fraction` ranks over a
   grid of p and n), hand-checked corner cases (n = 1, p = 100, whole p·n/100) and properties (the result is an input
   value, never decreases as p grows). `test_matches_nearest_rank_for_many_sizes` is this idea.
5. **How do you split the work across processes without changing a number?** Split at window boundaries, because
   windows are independent, and have each worker return per-window, per-endpoint partial results. Exactness needs raw
   or sorted latencies in the partials (merge them, then take percentiles); sketches would change the numbers slightly.
   Emit rows in a fixed order so the output is deterministic.
6. **Why `bisect_left` for the end bound?** It returns the first index with `ts >= end`, which is where `[start, end)`
   stops. `bisect_right` would include events at `end`: Bug 3 again, and adjacent windows would double count.

## Self-check rubric
| Area | Did I... |
|---|---|
| Problem solving | ☐ group the 12 failures into 5 families ☐ fix each cause at its source (not inside `iter_windows`) ☐ catch the CLI knock-on of the boundary fix ☐ find that the two budget tests have two different causes |
| Code quality | ☐ keep diffs small and the output format unchanged ☐ use exact arithmetic for the rank ☐ keep `[start, end)`, stable ties and an honest `scanned` ☐ leave `tests\` untouched |
| Verification | ☐ run the whole suite after every change ☐ confirm each bug with a probe or a test before editing ☐ time the scale tests and name what the counter cannot see ☐ add the tests listed in Part 2 |
| Communication | ☐ say hypothesis, check and result out loud ☐ explain complexity before and after ☐ name a trade-off (bisect vs bucketing) ☐ say what I would do with more time |
| AI collaboration | ☐ give the assistant the function, the failing output and the constraints ☐ ask for one small thing at a time ☐ check every suggestion against code and tests ☐ explain every line I kept without it |

## Reference solution map
Compare `starter\logtool` with `solution\logtool` in any diff tool; the two `tests` folders are identical.

| File in `solution\logtool\` | What changed | Why |
|---|---|---|
| `stats.py` | `_nearest_rank` (exact `Decimal` ceiling) used by `percentile`; `_stats_for` sorts once | Bug 1; Fix B |
| `normalize.py` | `count=1` removed from both `sub` calls | Bug 2 |
| `store.py` | `[start, end)`; sorted store with `bisect_left`; lazy stable sort; charge only the range; O(1) `span` | Bug 3; Fix A |
| `cli.py` | default end `last + 1`; `--to` must be after `--from` | Bug 3 knock-on; Bug 4 |
| `__init__`, `models`, `parser`, `timeutil`, `windows`, `report` | unchanged | the speed-up came from the store |

To run the reference: `cd solution`, then `python -m unittest discover -s tests -v` (44 tests, `OK`).
