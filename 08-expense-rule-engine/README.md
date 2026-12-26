# 08 · Expense Rule Engine ("Is This Claim Within Policy?")

> **Modeled on:** Shopify's pair-programming round and Canva's AI-assisted interview (an open-ended product task built
> in iterations while requirements change; judged on "could this be a PR?" and on AI collaboration) ·
> **Language:** Python 3.9+ · **Difficulty:** Medium · **Time box:** 75 min · **Skills:** extensible design,
> strategy and composite patterns, money handling, clarifying requirements, incremental delivery

## Scenario

You have joined the finance-tools team. Employees upload expense claims (one row per receipt, tagged with its trip)
and a small Python package flags the ones that break company policy. Today the policy is three hard-coded `if`s in
`check_expense`; finance changes it almost every month, so the code must grow into a **rule engine**. Requirements
arrive one iteration at a time and are incomplete on purpose: ask, or write your assumptions down.

## The repo you are given

```
starter/
├── expenses/
│   ├── models.py     # DATA MODEL: Expense, Violation
│   ├── loader.py     # LOGIC: load_expenses (raw CSV/JSON-style rows -> Expense)
│   ├── rules.py      # LOGIC: check_expense, the three hard-coded policy checks
│   ├── report.py     # LOGIC: summarize (totals overall, by category, by trip)
│   └── __init__.py   # the public API of the package
└── tests/
    ├── helpers.py                      # row builders, a cents-based oracle, seeded generators
    └── test_iteration{1,2,3,4}_*.py    # one test file per iteration (4 files)
```

## Set up and run the tests

From `starter/` (nothing to install; if `python` is not on your PATH try `python3`, `py -3` or `uv run python`):

```powershell
python -m unittest discover -s tests -v
python -m unittest discover -s tests -v -p "test_iteration2*.py"    # one iteration at a time
```

**Where you start: 48 tests, 36 failing** (`FAILED (failures=6, errors=30)`). The 6 failures are defects in existing
code; the 30 errors are `AttributeError`s for code you have not written yet. The other 12 pass and must stay green.

## Your task

In a real round the interviewer reveals **one iteration at a time**; pace yourself the same way. Tests for later
iterations exist already and stay red until you build the API they use (they import only names from the package root,
`import expenses as ex`; how you split the modules is up to you).

### Iteration 1 — Fix the checks, then turn them into rules (~25 min)

**1a. Triage (~10 min).** QA attached three notes to the ticket for today's code. The causes are in more than one
file and fixing one can uncover another, so fix causes, not symptoms:

1. "Restaurant expenses at exactly the limit are being flagged."
2. "The same expense is judged differently depending on how its category was typed (`Restaurant`, `RESTAURANT `)."
3. "Money totals in the summary are sometimes off by a fraction of a cent."

**1b. Rules as data (~15 min).** `check_expense`, `load_expenses` and `summarize` keep their signatures. Policy v1
keeps its rule ids: restaurant expenses **over** 75.00 (`restaurant_limit`), alcohol is never reimbursable
(`no_alcohol`), any single expense **over** 500.00 (`single_expense_limit`). Express it as data instead of `if`s:

```python
Engine(rules).evaluate(expenses) -> list[Violation]
MaxAmount(category: str | None, limit: Decimal, *, rule_id="max_amount")    # category None = every category
ForbiddenCategory(category: str, *, rule_id="forbidden_category")
```

* A fired rule yields `Violation(rule_id, expense_id, message)`; the message names the amount and the limit.
* Money is `Decimal` everywhere (model, rules, summary), never `float`. Row amounts are text with at most two
  decimals; `12.505`, `-5.00`, `1e3`, `nan`, `$5` stay a `ValueError("row N: ...")`, never silently rounded.
* Categories are free text: `Restaurant `, `RESTAURANT` and `restaurant` are one category in the loader, in the rules
  (constructor arguments too) and in the summary, which reports lower-case names.

### Iteration 2 — Trip-level rules (~15 min)

Finance: "a trip may not exceed 2,000.00 in total" and "hotels may not exceed 600.00 per trip". A **trip** is every
expense that shares a `trip_id`.

```python
MaxTripTotal(limit: Decimal, *, rule_id="max_trip_total")
MaxPerCategoryPerTrip(category: str, limit: Decimal, *, rule_id="max_per_category_per_trip")
```

* A trip rule needs *all* of a trip's expenses: talk the engine design through before you prompt for it.
* It fires once per trip, only when the total is strictly over the limit, with one violation whose `expense_id` is
  `None` and whose message names the total and the limit. Trips are judged separately.
* `Violation` gains `trip_id`: every violation the engine returns carries the trip it belongs to.

### Iteration 3 — Composite rules and explanations (~15 min)

Finance: "flag restaurant spending over 75.00 *on a weekend*".

```python
OnWeekend(*, rule_id="on_weekend")                 # Saturday or Sunday of incurred_on, as given
AllOf(*rules, rule_id="all_of");  AnyOf(*rules, rule_id="any_of");  Not(rule, *, rule_id="not")
explain(violation) -> str
```

* A rule *fires* when it reports a violation. `AllOf` fires when every child fires, `AnyOf` when at least one does,
  `Not` when its child does not. They nest to any depth; `AllOf()` and `AnyOf()` with no children are a `ValueError`.
* A composite made only of trip-level children is judged once per trip (`expense_id=None`); one with any
  expense-level child is judged once per expense, and its violation carries that expense's id.
* `Violation.reasons` holds the child violations behind a composite's violation: all of an `AllOf`'s children, and
  those children of an `AnyOf` that fired. Decide what a `Not` should say, and be ready to defend it.
* `explain` renders one line per violation in that tree, parent first, children indented deeper, each line holding the
  rule id. For example (the wording is yours):

```text
policy: at least one condition holds
  - weekend_restaurant_spend: all conditions hold
    - max_amount: amount 80.00 exceeds 75.00 for category restaurant
    - on_weekend: incurred on a weekend (2026-01-03)
```

### Iteration 4 — Config, new rule types, severity, order (~20 min)

Finance wants to edit policy as JSON, and other teams will add rule types **without touching the engine**.

```python
build_engine(configs: Iterable[Mapping], registry=None) -> Engine
default_registry() -> registry                      # a new one per call; knows the built-in types
registry.register(type_name: str, factory: Callable[[Mapping], Rule]) -> None
```

* A config entry is a plain dict, e.g. `{"type": "max_amount", "id": "restaurant_limit", "category": "restaurant",
  "limit": "75.00", "severity": "warning"}`. Built-in types: `max_amount`, `forbidden_category`, `on_weekend`,
  `max_trip_total`, `max_per_category_per_trip`, `all_of` and `any_of` (key `rules`, a list), `not` (key `rule`). `id`
  becomes the rule id (default: the type name); limits are strings. `severity` is `"error"` (default) or `"warning"`
  for **every** type, including types registered later whose factory knows nothing about it. Registered types must
  also work inside `all_of`, `any_of` and `not`.
* Bad configs raise `ValueError` from `build_engine`, not later from `evaluate`. An unknown type names it and lists the
  known ones; a missing parameter names the parameter. Registering a type twice (built-ins included) is an error, and
  two registries never share state.
* **The rule contract.** The engine must run *any* object with `rule_id`, `scope` (`"expense"` or `"trip"`) and
  `evaluate(ctx) -> list[Violation]`; `ctx.trip_id` is the trip, `ctx.expenses` all of its expenses and `ctx.expense`
  the expense being judged (`None` for trip scope). The test file defines its own `WeekendSpend` rule outside the
  package, registers it and expects it to work. An unknown `scope` is a `ValueError` at `Engine(...)` time.
* `Engine.evaluate` returns a **deterministic** order, whatever order the rules and expenses came in: errors before
  warnings, then by trip id, trip-level before expense-level, then by expense id, rule id and message.

## Ground rules

* The AI assistant is allowed and expected. You own every line you keep: be able to explain it.
* Run the tests after every small change. Do not edit existing tests (adding your own is encouraged).
* Requirements are incomplete on purpose (currency? time zone for "weekend"? a trip without an id?): ask or write
  each assumption down, and say them out loud at the end. Do not gold-plate: no plugin discovery, DSL or database.

## What the interviewer is watching

* **Requirements:** do you surface the questions that change the design (currency, trip boundary, time zone) first?
* **Design for change:** after iteration 4, is a new rule type one class plus one registration, with no engine edit?
* **Code quality ("PR-ready?"):** `Decimal` money, one place for category normalization, early validation, no globals.
* **Verification:** tests after each step, a case of your own, AI output checked against the contract, no test bent.
* **Communication:** you narrate trade-offs and can explain how a nested composite is evaluated.
* **AI collaboration:** you own the design, the AI types parts of it. Weak patterns: *AI Showcase* (clever prompts as
  a show), *Feature Marathon* (an iteration 5 nobody asked for), *Hands-Off* (accepting code you cannot explain).

## Stretch questions

1. A trip-level rule sits inside an `AllOf` with expense-level rules: how often is the trip total computed?
2. Finance goes international (EUR and USD, limits per region). What changes in the model, loader and rules?
3. Auditors ask "which policy version flagged this expense in March?" What do you store?
4. Non-engineers edit the config. How do you validate and test a policy change before it goes live?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Read the six `FAIL` messages first: they are the defects. The 30 `ERROR`s are code that does not exist yet.
  A test that stays red after your fix may be waiting for a second fix.
* Hint 2: Before a trip-level rule, ask what a rule has to *see* to decide, and who decides how rules are grouped.
* Hint 3: About to write `if rule.kind == ...` in the engine? Re-read `WeekendSpend` in the iteration 4 tests first.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
