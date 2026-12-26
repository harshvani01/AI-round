# 06 · Log Analytics — Code Comprehension

> **Modeled on:** Google's code-comprehension pilot round (read, debug and optimize an existing codebase with an
> approved AI assistant) · **Language:** Python 3.9+ (standard library only) · **Difficulty:** Medium-Hard ·
> **Time box:** 60 min · **Skills:** reading an unfamiliar codebase, debugging by reproduction, percentiles,
> time windows, profiling by counting, bisect / single-pass aggregation

## Scenario
`logtool` turns raw web-access logs into a latency report for the SRE team. It parses each line, groups requests
into endpoint templates, splits the time range into windows, computes p50 / p95 / p99 and an error rate per
endpoint, and prints a "slowest endpoints" table. It is run on files of 100k to 1M lines. The on-call engineer
reports three things: the table has more rows than the service has endpoints, some percentiles and window totals
do not add up, and a day-long report on a big file takes far too long. You did not write this code. You have an
AI assistant, a test suite and about an hour.

## The repo you are given
`starter/` is a 10-module package (about 530 lines) plus 44 tests. Read it before you prompt anything.

```text
starter/
├── logtool/
│   ├── models.py     DATA MODEL: LogEvent, EndpointStats, WindowSummary, ParseResult (plain dataclasses)
│   ├── timeutil.py   ISO-8601 "...Z" text <-> epoch seconds (UTC)
│   ├── parser.py     one log line -> LogEvent; a whole file -> ParseResult (events + what was skipped)
│   ├── normalize.py  request path -> endpoint template
│   ├── store.py      LogStore: in-memory events, query(start, end, method), scanned counter, scan_budget
│   ├── stats.py      percentile() and summarize(): per-endpoint latency and error figures
│   ├── windows.py    iter_windows(): fixed-width time windows, each one summarised
│   ├── report.py     top_slowest() ranking and the plain-text tables
│   └── cli.py        argparse entry point: python -m logtool.cli
└── tests/            helpers.py (seeded log generator, builders) + 8 test modules
```

`models.py` is the data model; everything else is logic. `store.py` is the only code that reads the stored events
directly, and it counts its own work: `store.scanned` grows by the number of events a query had to examine, and
`LogStore(events, scan_budget=N)` raises `BudgetExceeded` once the running total passes `N`.

Log line format: `2026-03-14T09:26:53Z GET /orders/1234/items?x=1 200 87ms 512B`
(timestamp, method, target, status, latency in `ms` or `s`, response size).

## Set up and run the tests
No installs: Python 3.9+ and the standard library only.

```powershell
cd starter
python -m unittest discover -s tests -v
```

If `python` is not on your PATH, use `python3`, `py -3` or `uv run python` instead. The suite takes a couple of
seconds. **Starting point: 44 tests, 12 failing (11 failures + 1 error).** To run one class while you work:
`python -m unittest discover -s tests -k PercentileTests -v`.

To try the tool itself (`-` as the file name reads stdin):

```powershell
python -m logtool.cli access.log --top 3 --window 10
```

For this five-line `access.log`, the correct output looks like the block below it:

```text
2026-03-14T09:26:53Z GET /orders/1234/items?x=1 200 87ms 512B
2026-03-14T09:26:54Z GET /orders/77/items 200 140ms 512B
2026-03-14T09:26:55Z GET /orders/1234/items/2 500 2s 90B
2026-03-14T09:27:10Z POST /login 200 310ms 64B
2026-03-14T09:27:12Z GET /orders/9/items 200 95ms 512B
```

```text
ENDPOINT                   COUNT   ERR%     P50     P95     P99     MAX
GET /orders/:id/items/:id      1  100.0  2000.0  2000.0  2000.0  2000.0
POST /login                    1    0.0   310.0   310.0   310.0   310.0
GET /orders/:id/items          3    0.0    95.0   140.0   140.0   140.0

WINDOW START          REQUESTS  ERRORS  ERR%
2026-03-14T09:26:53Z         3       1  33.3
2026-03-14T09:27:03Z         2       0   0.0
```

## Your task
Work in `starter/`. Do not edit the existing tests; adding your own is encouraged.

### Part 0 — Read and explain (~10 min, no code)
Before changing anything, answer these from the code, naming the file and function that proves each answer:
1. What unit is `latency_ms` after parsing, and where does a latency written as `2s` get converted?
2. Where, and at which stage of the pipeline, is the number of distinct endpoints kept under control?
3. What happens to a malformed line? Can the person running the CLI tell, and what is the exit code?
4. Which function runs once per window, and what does one call cost as the log grows?
5. Which status codes count as errors, and what is the denominator of the `ERR%` column?
6. How are ties in the ranking broken, and what is `min_count` for?

### Part 1 — Debug (~20 min)
Get the correctness tests green. The symptoms the team has seen: more endpoint rows than endpoints; some
percentiles are wrong and one input crashes; request counts per window do not add up to the number of lines;
the CLI accepts a time range that contains nothing. For each one: reproduce it, form a hypothesis, confirm it,
then fix the cause (a patch that only silences the symptom does not count). Ten of the 12 failing tests are
about correctness; the other two are the budget tests that belong to Part 2.

### Part 2 — Optimize (~20 min)
`python -m unittest discover -s tests -k ScaleTests -v` builds 100,000 events and asks for a whole day of
1-minute windows. To pass:
* The windows pass may examine at most 3 x 100,000 events in total, as counted by `LogStore.scanned`
  (enforced through `scan_budget`).
* `top_slowest` may sort each endpoint's latencies about once; one of the tests counts latency comparisons.
* Results, public function signatures and the CLI output format stay exactly the same.

Measure before you change anything, and be ready to explain the complexity before and after.

### Part 3 — Stretch (optional, discussion only)
No code: pick two of the stretch questions below and answer them out loud.

## Ground rules
* The AI assistant is allowed and expected. You own every line you keep and must be able to explain it without it.
* Run the tests after every change, and re-run the whole suite, not only the test you were working on.
* Do not edit or delete existing tests. Do not disable or under-report the `scanned` counter: it must keep meaning
  "events examined".
* Keep public function signatures and the table output format unchanged. Standard library only.
* Docstrings are the contract. If a docstring and the code disagree, decide which one is right from the callers
  and the tests, and say why.
* Fix causes, not symptoms, and add a test for every bug you fix.

## What the interviewer is watching
* **Reading first:** can you explain the data flow from `cli.main` down to the store in a minute, before prompting?
* **Prompting with context:** you name the function, the failing test and its output, and ask for one small thing at
  a time ("fix my repo" is a red flag).
* **Validating AI output:** every suggestion is checked against the code and the tests; a confident explanation you
  have not reproduced is not evidence.
* **Debugging method:** reproduce, hypothesis, confirm, then fix the root cause; no special-casing a test.
* **Optimizing by measurement:** you count or profile before changing anything, state the complexity before and
  after, and never game the counter.
* **Regression discipline:** the full suite after each change; behavior and output format preserved.
* **Communication:** you narrate plans and trade-offs, and say what you would do with more time.

## Stretch questions
1. The file is 50 GB and does not fit in memory. What do you stream, what do you keep, and what happens to `LogStore`?
2. Events arrive out of order while queries are being served. What does your index do about it, and what does it cost?
3. Why can't you combine two windows' p99 values by averaging them? Which approximate structure would you use
   (t-digest, histograms) and what accuracy do you give up?
4. How would you test a new percentile implementation without trusting your own formula?
5. How would you split the work across processes without changing a single number in the report?

<details><summary>Hints (spoilers)</summary>

* Start with the failing tests in `test_stats`, `test_normalize`, `test_store` and `test_windows`. Each name says
  which behavior is wanted: compare it with the docstring of the function under test.
* Do not guess where the time goes. `LogStore.scanned` already counts work: print it for 2,500, 5,000 and 10,000
  events with 1-minute windows and see what it multiplies with. Then look for how often `sorted(` runs per endpoint.
* After every fix, re-run the whole suite. A correct fix can turn a test that was green red: that means some other
  code relied on the old behavior, and the contract (the docstring) tells you which side is wrong.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
